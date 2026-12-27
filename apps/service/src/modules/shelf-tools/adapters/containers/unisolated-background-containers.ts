import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BackgroundContainers,
  type BackgroundEnd,
  type BackgroundOffice,
  type BackgroundProgram,
} from "../../ports/background-containers.js";
import { BOOTSTRAP, officeClock } from "./background-runner.js";
import { converse } from "./runner-conversation.js";

/**
 * The end-to-end tests' stand-in, where no Docker answers: the real runner in a plain Node process
 * of this computer. It keeps nothing apart, so it only ever runs the tests' own tools.
 */
export class UnisolatedBackgroundContainers extends BackgroundContainers {
  prepare(): Promise<void> {
    return Promise.resolve();
  }

  async run(
    program: BackgroundProgram,
    office: BackgroundOffice,
    signal: AbortSignal,
  ): Promise<BackgroundEnd> {
    const folder = await mkdtemp(join(tmpdir(), "office-background-"));
    try {
      const child = spawn(process.execPath, ["-e", BOOTSTRAP], {
        cwd: folder,
        env: officeClock(),
        stdio: "pipe",
      });
      return await converse(child, program, office, signal, () => {
        child.kill("SIGKILL");
        return Promise.resolve();
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  removeLeftovers(): Promise<void> {
    return Promise.resolve();
  }
}
