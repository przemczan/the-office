import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { constants } from "node:os";
import { setImmediate as nextTurn } from "node:timers/promises";
import { Logger } from "@nestjs/common";
import {
  LOG_LINE_LENGTH,
  MESSAGE_BYTES,
  RUN_MEMORY_MEGABYTES,
  RUN_MS,
  RUN_OUTPUT_BYTES,
  RUN_OUTPUT_LINES,
} from "../../domain/background-limits.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import {
  ContainersUnavailable,
  type BackgroundEnd,
  type BackgroundOffice,
  type BackgroundProgram,
} from "../../ports/background-containers.js";
import { checkedCall, onTheWire } from "../wire/tool-call-wire.js";
import { placeIn, runnerMessage, startMessage, type RunnerMessage } from "./background-runner.js";

/** How long a run may take, with what it may send; the start isn't the tool's, so it is apart. */
export interface RunLimits {
  readonly startMs: number;
  readonly runMs: number;
  readonly messageBytes: number;
  readonly outputBytes: number;
  readonly outputLines: number;
}

export const RUN_LIMITS: RunLimits = {
  startMs: 30_000,
  runMs: RUN_MS,
  messageBytes: MESSAGE_BYTES,
  outputBytes: RUN_OUTPUT_BYTES,
  outputLines: RUN_OUTPUT_LINES,
};

/** Past this many calls waiting, no more of the tool's lines are read until one is answered. */
const CALLS_AT_ONCE = 10;
const ERROR_TAIL_LENGTH = 2_000;
/** How a process ends that ran out of memory: killed by the system, or given up by Node. */
const OUT_OF_MEMORY_CODES: readonly (number | null)[] = [137, 134];
const NEWLINE = 0x0a;

const logger = new Logger("BackgroundRun");

/**
 * Talks with a runner that `child` holds, from its start to its end. `kill` ends the runner for
 * good, whatever its code does; it is called whichever way the run ended, and waited for.
 */
export async function converse(
  child: ChildProcessWithoutNullStreams,
  program: BackgroundProgram,
  office: BackgroundOffice,
  signal: AbortSignal,
  kill: () => Promise<void>,
  limits: RunLimits = RUN_LIMITS,
): Promise<BackgroundEnd> {
  let started = false;
  let end: BackgroundEnd | undefined;
  let errorTail = "";
  const killNow = (): void => {
    kill().catch((error: unknown) =>
      logger.warn(`A background run wasn't ended: ${String(error)}`),
    );
  };
  const endWith = (ended: BackgroundEnd): void => {
    if (end) return;
    end = ended;
    clearTimeout(timer);
    child.stdin.end();
    // What the tool still sends is dropped, so a full pipe never holds its container back.
    child.stdout.resume();
    killNow();
  };
  const failWith = (message: string, stack = ""): void => {
    const paths = program.files.map(({ path }) => path);
    endWith({ kind: "failed", error: { message, ...placeIn(stack, paths) } });
  };

  const stop = (): void => endWith({ kind: "stopped" });
  let timer = setTimeout(killNow, limits.startMs);
  signal.addEventListener("abort", stop, { once: true });

  const closed = new Promise<number | null>((resolve) => {
    child.once("error", (error) => {
      errorTail += error.message;
      resolve(null);
    });
    child.once("close", (code, by) => {
      // As docker's own exit code tells it of a program a signal ended.
      resolve(by === null ? code : 128 + constants.signals[by]);
    });
  });
  child.stderr.on("data", (chunk: Buffer) => {
    errorTail = (errorTail + chunk.toString()).slice(-ERROR_TAIL_LENGTH);
  });
  // A runner that ended takes no more input; `closed` tells of that.
  child.stdin.on("error", () => undefined);

  const calls = new Set<Promise<void>>();
  const answer = async (id: number, call: unknown): Promise<void> => {
    const line = JSON.stringify({ id, ...(await outcome(office, call)) });
    if (end || child.stdin.write(`${line}\n`)) return;
    await Promise.race([once(child.stdin, "drain"), closed]).catch(() => undefined);
  };
  const take = async (message: RunnerMessage): Promise<void> => {
    if ("ready" in message) {
      if (started) return;
      started = true;
      clearTimeout(timer);
      timer = setTimeout(
        () => failWith(`It ran longer than ${limits.runMs / 1000} seconds.`),
        limits.runMs,
      );
    } else if ("call" in message) {
      const answered = answer(message.id, message.call).finally(() => calls.delete(answered));
      calls.add(answered);
      if (calls.size >= CALLS_AT_ONCE) await Promise.race([...calls, closed]);
    } else if ("log" in message) {
      office.log(cutLine(message.log));
    } else if ("failed" in message) {
      failWith(cutLine(message.failed.message), message.failed.stack);
    } else if ("done" in message) {
      endWith({ kind: "done" });
    }
  };

  if (signal.aborted) stop();
  else child.stdin.write(`${startMessage(program)}\n`);
  try {
    for await (const line of linesOf(child.stdout, limits)) {
      if (end) break;
      const message = runnerMessage(line);
      if (message) await take(message);
    }
  } catch (error) {
    if (error instanceof TooMuchOutput) failWith(error.message);
    else if (!end) logger.warn(`A background run's output broke off: ${String(error)}`);
  }

  // Its output may have ended while it goes on.
  const code = await Promise.race([closed, wait(limits.runMs).then(() => null)]);
  clearTimeout(timer);
  signal.removeEventListener("abort", stop);
  await kill();
  if (end) return end;
  if (!started) {
    throw new ContainersUnavailable(errorTail.trim() || "The container didn't start in time.");
  }
  return {
    kind: "failed",
    error: {
      message: OUT_OF_MEMORY_CODES.includes(code)
        ? `It used more than its ${RUN_MEMORY_MEGABYTES} MB of memory.`
        : "It ended itself before its work was done.",
      file: null,
      line: null,
    },
  };
}

async function outcome(office: BackgroundOffice, given: unknown): Promise<object> {
  try {
    const call = checkedCall(given);
    return { answer: onTheWire(call, await office.answer(call)) };
  } catch (error) {
    if (error instanceof ToolCallRefused) {
      return { refusal: { code: error.code, message: error.message } };
    }
    logger.error("A background run's call failed", error instanceof Error ? error.stack : error);
    return { refusal: { code: "no-answer", message: "The Office couldn't answer." } };
  }
}

function cutLine(line: string): string {
  return line.length <= LOG_LINE_LENGTH ? line : `${line.slice(0, LOG_LINE_LENGTH - 1)}…`;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms).unref();
  });
}

class TooMuchOutput extends Error {
  constructor() {
    super("It sent The Office more than a background run may.");
  }
}

/** The lines of the stream, which the tool's code writes: `TooMuchOutput` before they fill memory. */
async function* linesOf(
  stream: AsyncIterable<Buffer>,
  { messageBytes, outputBytes, outputLines }: RunLimits,
): AsyncGenerator<string> {
  let pending: Buffer[] = [];
  let pendingBytes = 0;
  let bytes = 0;
  let lines = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    if (bytes > outputBytes) throw new TooMuchOutput();
    let from = 0;
    for (let to = chunk.indexOf(NEWLINE); to !== -1; to = chunk.indexOf(NEWLINE, from)) {
      lines += 1;
      // A line may come whole in one chunk, so its size is checked at its end too.
      const lineBytes = pendingBytes + to - from;
      if (lines > outputLines || lineBytes > messageBytes) throw new TooMuchOutput();
      yield Buffer.concat([...pending, chunk.subarray(from, to)]).toString();
      pending = [];
      pendingBytes = 0;
      from = to + 1;
    }
    pending.push(chunk.subarray(from));
    pendingBytes += chunk.length - from;
    if (pendingBytes > messageBytes) throw new TooMuchOutput();
    // A tool that never stops writing would else keep the service, and the run's own timer, waiting.
    await nextTurn();
  }
}
