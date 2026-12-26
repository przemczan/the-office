import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ToolCallRefused, type ToolCall } from "../../domain/tool-call.js";
import type { ToolEvent } from "../../domain/tool-event.js";
import { ContainersUnavailable } from "../../ports/background-containers.js";
import { BOOTSTRAP } from "./background-runner.js";
import { converse, RUN_LIMITS, type RunLimits } from "./runner-conversation.js";

const DONE: ToolEvent = {
  id: "event-1",
  kind: "task.done",
  record: "task-1",
  at: new Date("2026-12-01T10:00:00.000Z"),
  from: "in-progress",
  to: "done",
};

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "background-run-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

/** Runs the files in a Node of this computer, with the runner a container would get. */
async function run(
  files: Readonly<Record<string, string>>,
  {
    answer = () => Promise.resolve({}),
    limits = {},
    signal = new AbortController().signal,
    events = [DONE],
    command = process.execPath,
  }: {
    answer?: (call: ToolCall) => Promise<unknown>;
    limits?: Partial<RunLimits>;
    signal?: AbortSignal;
    events?: readonly ToolEvent[];
    command?: string;
  } = {},
) {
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
}

describe("a background run", () => {
  it("gives the tool each event in turn, waits for its work and keeps what it logs", async () => {
    const calls: ToolCall[] = [];
    const { end, log } = await run(
      {
        "background.js": `import "./office.js";
          import { note } from "./shared/note.js";
          office.on("task.done", async (event) => {
            await new Promise((resolve) => setTimeout(resolve, 20));
            await note(event);
          });
          process.stdout.write("half a line");
          console.warn("started", 1);`,
        "shared/note.js": `export const note = async ({ id, record, at, from, to }) => {
          office.log(id, at, from, to, await office.data.get(record));
          office.data.set("nobody waits", 1);
        };`,
      },
      {
        events: [DONE, { ...DONE, id: "event-2" }],
        answer: (call) => {
          calls.push(call);
          return Promise.resolve(call.call === "data.get" ? { value: 7, revision: 1 } : {});
        },
      },
    );

    expect(end).toEqual({ kind: "done" });
    expect(log).toEqual([
      "started 1",
      "event-1 2026-12-01T10:00:00.000Z in-progress done 7",
      "event-2 2026-12-01T10:00:00.000Z in-progress done 7",
    ]);
    expect(calls.map(({ call }) => call)).toEqual(["data.get", "data.set", "data.get", "data.set"]);
  });

  it("answers a refusal with its code, and a call it doesn't know as wrong", async () => {
    const { log } = await run(
      {
        "background.js": `const codeOf = (call) => call.catch(({ code }) => code);
          office.log(await codeOf(office.read.projects()));
          office.log(await codeOf(office.create.idea({ notes: 5 })));
          office.log(typeof office.copy, typeof office.openLink);`,
      },
      { answer: () => Promise.reject(new ToolCallRefused("not-allowed", "No.")) },
    );

    expect(log).toEqual(["not-allowed", "wrong-call", "undefined undefined"]);
  });

  it.each([
    [
      "an error it doesn't catch",
      `\n\noffice.on("task.done", () => { throw new Error("Oh"); });`,
      { message: "Oh", file: "background.js", line: 3 },
    ],
    [
      "a rejection nobody handles",
      `\nPromise.reject(new Error("Lost"));\nawait office.data.list();`,
      { message: "Lost", file: "background.js", line: 2 },
    ],
    [
      "code that doesn't parse",
      `\nconst = 1;`,
      { message: "Unexpected token '='", file: "background.js", line: 2 },
    ],
    [
      "waiting for nothing",
      "await new Promise(() => undefined);",
      { message: "The background part waits for something that never comes.", file: null },
    ],
    [
      "ending itself",
      "process.exit(0);",
      { message: "It ended itself before its work was done.", file: null },
    ],
    [
      "more memory than it has",
      "const all = []; for (;;) all.push(new Array(1e5).fill(all.length));",
      { message: "It used more than its 256 MB of memory.", file: null },
    ],
  ])("fails on %s", async (_what, code, error) => {
    const { end } = await run({ "background.js": code });

    expect(end).toMatchObject({ kind: "failed", error });
  });

  it("is ended when it runs too long, even while it never lets go", async () => {
    const { end } = await run({ "background.js": "for (;;);" }, { limits: { runMs: 300 } });

    expect(end).toMatchObject({
      kind: "failed",
      error: { message: "It ran longer than 0.3 seconds." },
    });
  });

  it.each([
    ["one endless line", `process.stdout.write("x".repeat(5000)); await office.data.list();`],
    [
      "one long line that comes with its end",
      `process.stdout.write("x".repeat(5000) + "\\n"); await office.data.list();`,
    ],
    [
      "lines without end",
      `for (let at = 0; at < 200; at += 1) process.stdout.write("x".repeat(100) + "\\n"); await office.data.list();`,
    ],
  ])("is ended when it floods The Office with %s", async (_what, code) => {
    const { end } = await run(
      { "background.js": code },
      {
        limits: { messageBytes: 2_000, outputBytes: 10_000 },
        answer: () => new Promise(() => undefined),
      },
    );

    expect(end).toMatchObject({
      error: { message: "It sent The Office more than a background run may." },
    });
  });

  it("lets The Office go on, and is ended in time, while it writes without end", async () => {
    let longestWait = 0;
    let last = performance.now();
    const beat = setInterval(() => {
      longestWait = Math.max(longestWait, performance.now() - last);
      last = performance.now();
    }, 10);
    const { end } = await run(
      {
        "background.js": `import { writeSync } from "node:fs";
          const lines = "\\n".repeat(20_000);
          for (;;) try { writeSync(1, lines); } catch {}`,
      },
      { limits: { runMs: 2_000, outputLines: Infinity } },
    );
    clearInterval(beat);

    expect(end).toMatchObject({ error: { message: "It ran longer than 2 seconds." } });
    expect(Math.max(longestWait, performance.now() - last)).toBeLessThan(1_500);
  });

  it("is ended when it writes more lines than it may, however short", async () => {
    const { end } = await run(
      { "background.js": `process.stdout.write("\\n".repeat(500)); await office.data.list();` },
      { limits: { outputLines: 100 }, answer: () => new Promise(() => undefined) },
    );

    expect(end).toMatchObject({
      error: { message: "It sent The Office more than a background run may." },
    });
  });

  it("reads no more of a stack the tool wrote itself than an error has", async () => {
    const { end } = await run({
      "background.js": `const stack = "/files/".repeat(1_000_000) + "background.js:7";
        process.stdout.write("\\n" + JSON.stringify({ failed: { message: "Mine", stack } }) + "\\n");
        await new Promise((resolve) => setTimeout(resolve, 10_000));`,
    });

    expect(end).toEqual({ kind: "failed", error: { message: "Mine", file: null, line: null } });
  }, 10_000);

  it("stops at once when it is told to", async () => {
    const stopping = new AbortController();
    const { end } = await run(
      { "background.js": "office.data.list(); setInterval(() => undefined, 1000);" },
      {
        signal: stopping.signal,
        answer: () => {
          stopping.abort();
          return Promise.resolve({ names: [] });
        },
      },
    );

    expect(end).toEqual({ kind: "stopped" });
  });

  it("isn't the tool's failure when nothing starts", async () => {
    await expect(run({ "background.js": "" }, { command: "no-such-program" })).rejects.toThrow(
      ContainersUnavailable,
    );
  });
});
