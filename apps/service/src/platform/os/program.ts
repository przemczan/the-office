import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { join } from "node:path";
import type { OperatingSystem } from "./operating-system.js";
import type { ProcessTrees } from "./process-trees.js";

/** A program a user named by its command, such as a local MCP server's `npx`, to start without a shell. */
export interface Program {
  readonly command: string;
  readonly arguments: readonly string[];
  readonly workingFolder: string;
  /** Its whole environment: nothing is inherited beyond it. */
  readonly environment: Readonly<Record<string, string>>;
}

/**
 * Starts the program, its command found on the PATH of its own environment, each argument passed
 * as given. Started as `processTrees` needs, so `end` ends it with everything it started. Its
 * standard streams are pipes.
 */
export function startProgram(
  program: Program,
  processTrees: ProcessTrees,
): ChildProcessWithoutNullStreams {
  // With every stream a pipe, none of them is null.
  return spawn(program.command, [...program.arguments], {
    cwd: program.workingFolder,
    env: { ...program.environment },
    stdio: "pipe",
    detached: processTrees.detached,
  }) as ChildProcessWithoutNullStreams;
}

/** Whether `environment`'s PATH finds `command` as a shell would. */
export async function isOnPath(
  command: string,
  environment: Readonly<Record<string, string>>,
  { paths }: Pick<OperatingSystem, "paths">,
): Promise<boolean> {
  const folders = (environment["PATH"] ?? "").split(paths.pathListSeparator).filter(Boolean);
  const runnable = await Promise.all(folders.map((folder) => canRun(join(folder, command))));
  return runnable.includes(true);
}

function canRun(file: string): Promise<boolean> {
  return access(file, constants.X_OK).then(
    () => true,
    () => false,
  );
}
