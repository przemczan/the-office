import { homedir } from "node:os";
import { linux } from "./linux.js";
import type { OperatingSystem } from "./operating-system.js";

/** The system The Office runs on, for the user it runs as. The only reader of process.platform. */
export function currentOperatingSystem(): OperatingSystem {
  if (process.platform !== "linux" || !process.getuid || !process.getgid) {
    throw new Error(`The Office runs on Linux, not on ${process.platform}.`);
  }
  return linux({
    variables: process.env,
    homeDirectory: homedir(),
    userId: process.getuid(),
    groupId: process.getgid(),
  });
}

/** The CPU The Office runs on, in Node's words (`x64`, `arm64`), as a release's tarball names it. */
export function processorArchitecture(): string {
  return process.arch;
}
