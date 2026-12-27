import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolCall } from "../../domain/tool-call.js";
import type { ToolEvent } from "../../domain/tool-event.js";
import { BOOTSTRAP } from "./background-runner.js";
import { converse, RUN_LIMITS, type RunLimits } from "./runner-conversation.js";

export interface NodeRun {
  readonly events: readonly ToolEvent[];
  readonly answer?: (call: ToolCall) => Promise<unknown>;
  readonly limits?: Partial<RunLimits>;
  readonly signal?: AbortSignal;
  readonly command?: string;
}

/** Runs a tool's files in a Node of this computer, with the runner a container would get. */
export async function runInNode(
  files: Readonly<Record<string, string>>,
  {
    events,
    answer = () => Promise.resolve({}),
    limits = {},
    signal = new AbortController().signal,
    command = process.execPath,
  }: NodeRun,
) {
  const folder = await mkdtemp(join(tmpdir(), "background-run-"));
  try {
    const log: string[] = [];
    const child = spawn(command, ["--max-old-space-size=64", "-e", BOOTSTRAP], {
      cwd: folder,
      stdio: "pipe",
    });
    const ended = new Promise((resolve) => child.once("close", resolve));
    const end = await converse(
      child,
      {
        runId: "run-1",
        file: "background.js",
        events,
        files: Object.entries(files).map(([path, text]) => ({
          path,
          content: new TextEncoder().encode(text),
          fetchedFrom: null,
        })),
      },
      { answer, log: (line) => log.push(line) },
      signal,
      () => {
        child.kill("SIGKILL");
        return Promise.resolve();
      },
      { ...RUN_LIMITS, ...limits },
    );
    await ended;
    return { end, log };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
