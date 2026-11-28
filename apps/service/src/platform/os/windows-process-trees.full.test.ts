import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { afterEach, describe, expect, it } from "vitest";
import { startedProcess, type StartedProcess } from "./process-trees.js";
import { isMarkedRunning, processMark } from "./process-trees.fixtures.js";
import { windowsProcessTrees } from "./windows-process-trees.js";

/**
 * A process with a child of its own, each marked, the child's id read from the parent's output.
 * The child is detached, so Node doesn't end it with its parent by itself.
 */
interface Helper {
  readonly parent: ChildProcess;
  readonly started: StartedProcess;
  readonly childId: number;
  readonly mark: string;
}

describe.skipIf(process.platform !== "win32")("windowsProcessTrees", () => {
  const processTrees = windowsProcessTrees(process.env);
  const helpers: Helper[] = [];

  afterEach(async () => {
    for (const { started } of helpers.splice(0)) {
      if (started.endedAt === undefined) await processTrees.end(started);
    }
  });

  const startHelper = async (): Promise<Helper> => {
    const mark = processMark();
    const parent = spawn(
      process.execPath,
      [
        "-e",
        `const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)", "--", ${JSON.stringify(mark)}], { stdio: "ignore", detached: true });
         console.log(child.pid);
         setInterval(() => {}, 1000);`,
        "--",
        mark,
      ],
      { stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
    );
    const started = startedProcess(parent);
    const [line] = (await once(createInterface({ input: parent.stdout }), "line")) as [string];
    const helper = { parent, started, childId: Number(line), mark };
    helpers.push(helper);
    return helper;
  };

  it("ends a process and the process it started", { timeout: 30_000 }, async () => {
    const { parent, started, childId, mark } = await startHelper();

    await processTrees.end(started);

    expect(await isMarkedRunning(parent.pid ?? 0, mark)).toBe(false);
    expect(await isMarkedRunning(childId, mark)).toBe(false);
  });

  it(
    "never ends a process that holds the id of one that ended, nor what it started",
    { timeout: 30_000 },
    async () => {
      const before = Date.now();
      const { parent, childId, mark } = await startHelper();
      // How The Office knew a process of its own that ended before the helper took its id.
      const ended: StartedProcess = {
        processId: parent.pid,
        startedAt: before - 60_000,
        endedAt: before - 1,
      };

      await processTrees.end(ended);
      await processTrees.endLeftovers(ended);

      expect(await isMarkedRunning(parent.pid ?? 0, mark)).toBe(true);
      expect(await isMarkedRunning(childId, mark)).toBe(true);
    },
  );

  it("ends nothing of a process Node has seen end", { timeout: 30_000 }, async () => {
    const { parent, childId, mark } = await startHelper();
    const seenEnded = { pid: parent.pid, exitCode: 0, signalCode: null };

    await processTrees.endDescendants(seenEnded);

    expect(await isMarkedRunning(childId, mark)).toBe(true);
  });
});
