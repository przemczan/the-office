import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { currentOperatingSystem } from "./current-operating-system.js";
import { startedProcess } from "./process-trees.js";
import { isRunning } from "./process-trees.fixtures.js";

describe("currentOperatingSystem", () => {
  const { defaultShell } = currentOperatingSystem();

  const run = (commandLine: string) => {
    const { file, arguments: shellArguments } = defaultShell.invocation(commandLine);
    return spawnSync(file, shellArguments, { encoding: "utf8" });
  };

  it("reports the command line's exit code", () => {
    expect(run("exit 3").status).toBe(3);
  });

  it("ends what a process left running after it ended", async () => {
    const { processTrees } = currentOperatingSystem();
    const folder = await mkdtemp(join(tmpdir(), "office-leftovers-"));
    try {
      const pidFile = join(folder, "left.pid");
      // Starts a process that outlives it, writes its id, and exits.
      const parent = spawn(
        process.execPath,
        [
          "-e",
          `const left = require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
           require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(left.pid));
           left.unref();`,
        ],
        { detached: processTrees.detached, stdio: "ignore" },
      );
      const parentProcess = startedProcess(parent);
      await new Promise((resolve) => parent.once("exit", resolve));
      const left = Number(await readFile(pidFile, "utf8"));
      expect(isRunning(left)).toBe(true);

      await processTrees.endLeftovers(parentProcess);

      expect(isRunning(left)).toBe(false);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  describe("defaultShell.couldNotRun", () => {
    let folder: string;

    beforeAll(async () => {
      folder = await mkdtemp(join(tmpdir(), "office-shell-"));
    });

    afterAll(async () => {
      await rm(folder, { recursive: true, force: true });
    });

    /** Runs the command line in the folder and asks the shell whether it could run it. */
    const couldNotRun = (commandLine: string): Promise<boolean> => {
      const environment = { ...process.env } as Record<string, string>;
      const { file, arguments: shellArguments } = defaultShell.invocation(commandLine);
      const { status } = spawnSync(file, shellArguments, {
        cwd: folder,
        env: environment,
        stdio: "ignore",
      });
      expect(status).not.toBe(0);
      return defaultShell.couldNotRun({
        commandLine,
        exitCode: status ?? -1,
        folder,
        environment,
      });
    };

    it("knows a program that isn't installed could not run", async () => {
      await expect(couldNotRun("office-no-such-program --version")).resolves.toBe(true);
    });

    it("knows a program that failed ran", async () => {
      await expect(couldNotRun(`"${process.execPath}" -e "process.exit(3)"`)).resolves.toBe(false);
    });

    it("knows a built-in command that failed ran", async () => {
      await expect(couldNotRun("cd office-no-such-folder")).resolves.toBe(false);
    });

    it("knows a program named by a path that leads nowhere could not run", async () => {
      await expect(couldNotRun("/office-nowhere/tool --version")).resolves.toBe(true);
    });
  });
});
