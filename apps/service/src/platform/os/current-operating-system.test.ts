import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { currentOperatingSystem } from "./current-operating-system.js";

describe("currentOperatingSystem", () => {
  const { defaultShell } = currentOperatingSystem();

  const run = (commandLine: string) => {
    const { file, arguments: shellArguments } = defaultShell.invocation(commandLine);
    return spawnSync(file, shellArguments, { encoding: "utf8" });
  };

  it("refuses any system but Linux, naming it", () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { ...platform, value: "win32" });
    try {
      expect(() => currentOperatingSystem()).toThrow("The Office runs on Linux, not on win32.");
    } finally {
      if (platform) Object.defineProperty(process, "platform", platform);
    }
  });

  it("runs a command line in the default shell with its quotes as written", () => {
    // Node's own path is quoted and may hold spaces.
    const result = run(`"${process.execPath}" -e "console.log(process.argv[1])" "two words"`);

    expect(result.error).toBeUndefined();
    expect(result.stdout.trim()).toBe("two words");
    expect(result.status).toBe(0);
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

    it("knows a file that isn't executable could not run", async () => {
      await writeFile(join(folder, "not-executable.sh"), "echo ran\n", { mode: 0o644 });

      await expect(couldNotRun("./not-executable.sh")).resolves.toBe(true);
    });
  });
});
