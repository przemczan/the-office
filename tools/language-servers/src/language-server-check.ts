import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { LspConnection } from "./lsp-connection.ts";

const KEPT_OUTPUT_CHARACTERS = 8_000;

export interface TimeLimits {
  /** How long the server may take to answer `initialize`. */
  readonly answerMs: number;
  /** How long it may take to end by itself once asked, before it is killed. */
  readonly endMs: number;
}

export type CheckResult =
  | { readonly answered: true }
  | { readonly answered: false; readonly reason: string; readonly output: string };

/**
 * Starts a language server, asks it `initialize` and ends it: a version flag proves less, as an
 * expired build still prints its version. The server leads a process group of its own, so what it
 * started ends with it; aborting `stop` ends them early.
 */
export async function checkLanguageServer(
  command: string,
  commandArguments: readonly string[],
  limits: TimeLimits,
  stop?: AbortSignal,
): Promise<CheckResult> {
  const server = spawn(command, commandArguments, { detached: true, stdio: "pipe" });
  const killGroup = () => killProcessGroup(server);
  stop?.addEventListener("abort", killGroup);
  // Writing to a server that quit fails; its exit is what gets reported.
  server.stdin.on("error", () => {});

  let output = "";
  const keepOutput = (chunk: Buffer) => {
    output = (output + chunk.toString("utf8")).slice(-KEPT_OUTPUT_CHARACTERS);
  };
  server.stdout.on("data", keepOutput);
  server.stderr.on("data", keepOutput);

  const connection = new LspConnection(server.stdin, server.stdout);
  const ended = endOf(server);
  try {
    const failure = await Promise.race([
      failureToInitialize(connection),
      ended,
      after(limits.answerMs, `gave no answer to initialize within ${limits.answerMs / 1000} s`),
    ]);
    if (failure !== undefined) return { answered: false, reason: failure, output: output.trim() };
    await Promise.race([askToEnd(connection).then(() => ended), ended, after(limits.endMs, "")]);
    return { answered: true };
  } finally {
    killGroup();
    stop?.removeEventListener("abort", killGroup);
  }
}

async function failureToInitialize(connection: LspConnection): Promise<string | undefined> {
  const { error } = await connection.request("initialize", {
    processId: process.pid,
    rootUri: null,
    capabilities: {},
  });
  if (error === undefined) return undefined;
  return `answered initialize with an error: ${JSON.stringify(error)}`;
}

async function askToEnd(connection: LspConnection): Promise<void> {
  connection.notify("initialized", {});
  await connection.request("shutdown");
  connection.notify("exit");
  connection.close();
}

/** Resolves, saying how, once the server has ended and its output is read to the end. */
function endOf(server: ChildProcess): Promise<string> {
  return new Promise((resolve) => {
    server.once("error", (error) => resolve(`could not be started: ${error.message}`));
    // A process it left behind would hold its output open, and "close" would never come.
    server.once("exit", () => killProcessGroup(server));
    server.once("close", (code, signal) =>
      resolve(`quit before answering initialize (${signal ?? `exit code ${code}`})`),
    );
  });
}

function after(ms: number, outcome: string): Promise<string> {
  return delay(ms, outcome, { ref: false });
}

function killProcessGroup(server: ChildProcess): void {
  if (server.pid === undefined) return;
  try {
    process.kill(-server.pid, "SIGKILL");
  } catch (error) {
    // Every process of the group has already ended.
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}
