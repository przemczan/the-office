import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { Injectable, Logger } from "@nestjs/common";
import { currentOperatingSystem } from "../../../../platform/os/current-operating-system.js";
import { startedProcess } from "../../../../platform/os/process-trees.js";
import type { ShellProgram } from "../../../../platform/os/shell.js";
import type { CommandOutcome } from "../../domain/command-run.js";
import { OutputMask } from "../../domain/output-mask.js";
import {
  CommandRunner,
  type CommandToRun,
  type FinishedCommand,
} from "../../ports/command-runner.js";

const logger = new Logger("ShellCommandRunner");

/** The end of the output kept in memory; filtering reads its end anyway. */
const OUTPUT_LIMIT_BYTES = 16 * 1024 * 1024;
/**
 * How long to read output still on its way once the command has exited. A process it started
 * and left running (a dev server, a build daemon) keeps its pipes open, so they may never close.
 */
const OUTPUT_GRACE_MS = 500;

/** Why The Office ended a command's tree before it exited by itself. */
type EndedBy = "timeout" | "stop";

/** How the shell's process ended. */
type Ending =
  | {
      readonly kind: "exited";
      readonly exitCode: number | null;
      readonly endedBy: EndedBy | undefined;
    }
  | { readonly kind: "not-started" };

/**
 * Runs a command line in the platform's default shell, or the Bash Agents have, ending its whole tree when time runs out
 * or it is stopped.
 */
@Injectable()
export class ShellCommandRunner extends CommandRunner {
  private readonly operatingSystem = currentOperatingSystem();

  async run(command: CommandToRun): Promise<FinishedCommand> {
    const startedAt = performance.now();
    const output = new OutputEnd(OUTPUT_LIMIT_BYTES);
    const file =
      command.outputFile === undefined
        ? undefined
        : await outputFile(command.outputFile, command.appendOutput === true);
    // Masked before the output's end is cut, so a cut can't fall inside a Secret variable's value
    // and leave the rest of it showing.
    const masked = (command.mask ?? OutputMask.NONE).chunks();
    const take = (bytes: Uint8Array): void => {
      const chunk = Buffer.from(bytes);
      output.add(chunk);
      file?.write(chunk);
    };
    let ending: Ending;
    try {
      ending = await this.runToEnd(command, (chunk) => take(masked.next(chunk)));
    } finally {
      take(masked.end());
      await file?.close();
    }
    const durationMs = Math.round(performance.now() - startedAt);
    return {
      outcome: await this.outcomeOf(command, ending),
      exitCode:
        ending.kind === "exited" && ending.endedBy === undefined
          ? (ending.exitCode ?? undefined)
          : undefined,
      durationMs,
      output: output.text(),
      droppedOutputBytes: output.droppedBytes,
    };
  }

  private runToEnd(command: CommandToRun, output: (chunk: Buffer) => void): Promise<Ending> {
    const invocation = this.shellOf(command).invocation(command.commandLine);
    const { processTrees } = this.operatingSystem;
    if (command.signal?.aborted) {
      return Promise.resolve({ kind: "exited", exitCode: null, endedBy: "stop" });
    }
    return new Promise((resolve) => {
      const child = spawn(invocation.file, invocation.arguments, {
        cwd: command.folder,
        env: command.environment,
        stdio: ["ignore", "pipe", "pipe"],
        detached: processTrees.detached,
        windowsHide: true,
        windowsVerbatimArguments: invocation.windowsVerbatimArguments,
      });
      const commandProcess = startedProcess(child);
      child.stdout.on("data", output);
      child.stderr.on("data", output);

      let endedBy: EndedBy | undefined;
      const end = (reason: EndedBy): void => {
        endedBy ??= reason;
        if (child.pid === undefined) return;
        void processTrees.end(commandProcess).catch((error: unknown) => {
          logger.warn(`The command's process ${child.pid} wasn't ended.`, error);
        });
      };
      const timer = setTimeout(() => end("timeout"), command.timeoutMs);
      const stop = (): void => end("stop");
      command.signal?.addEventListener("abort", stop, { once: true });
      const stopWatching = (): void => {
        clearTimeout(timer);
        command.signal?.removeEventListener("abort", stop);
      };

      // No shell to start, or no folder to start it in.
      child.once("error", (error) => {
        stopWatching();
        output(Buffer.from(`\n${error.message}`));
        resolve({ kind: "not-started" });
      });
      child.once("exit", (exitCode) => {
        stopWatching();
        resolve(afterOutput(child).then(() => ({ kind: "exited", exitCode, endedBy })));
      });
    });
  }

  private async outcomeOf(command: CommandToRun, ending: Ending): Promise<CommandOutcome> {
    if (ending.kind === "not-started") return "could-not-run";
    if (ending.endedBy === "timeout") return "timed-out";
    if (ending.endedBy === "stop") return "stopped";
    if (ending.exitCode === 0) return "passed";
    // Only the Project's shell tells a command it couldn't run from one that failed.
    if (ending.exitCode === null || command.inAgentBash === true) return "failed";
    const couldNotRun = await this.operatingSystem.defaultShell.couldNotRun({
      commandLine: command.commandLine,
      exitCode: ending.exitCode,
      folder: command.folder,
      environment: command.environment,
    });
    return couldNotRun ? "could-not-run" : "failed";
  }

  private shellOf({ inAgentBash }: CommandToRun): ShellProgram {
    const { defaultShell, agentShells } = this.operatingSystem;
    if (inAgentBash !== true) return defaultShell;
    const bash = agentShells.find(({ shell }) => shell === "bash");
    if (bash === undefined) throw new Error("This platform gives Agents no Bash.");
    return bash;
  }
}

/** A file a command's whole output is written to as it comes. */
interface OutputFile {
  write(chunk: Buffer): void;
  /** Once everything written is in the file. */
  close(): Promise<void>;
}

/** Opens `path` for a command's output, made, replaced or appended to, its folder made if missing. */
async function outputFile(path: string, append: boolean): Promise<OutputFile> {
  await mkdir(dirname(path), { recursive: true });
  const stream = createWriteStream(path, { flags: append ? "a" : "w" });
  await once(stream, "open");
  // A file that can't take more, such as on a full disk, ends short: the run goes on, its output's
  // end kept in memory as always.
  stream.on("error", () => undefined);
  return {
    write: (chunk) => stream.write(chunk),
    close: () => new Promise((resolve) => stream.end(resolve)),
  };
}

/** Waits for the output pipes to close, or stops reading them after OUTPUT_GRACE_MS. */
function afterOutput(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => {
      child.stdout?.destroy();
      child.stderr?.destroy();
      resolve();
    }, OUTPUT_GRACE_MS);
    child.once("close", () => {
      clearTimeout(giveUp);
      resolve();
    });
  });
}

/** The last bytes a command printed, decoded at the end so no character is cut in two mid-way. */
class OutputEnd {
  private readonly chunks: Buffer[] = [];
  private bytes = 0;
  droppedBytes = 0;

  constructor(private readonly limitBytes: number) {}

  add(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.bytes += chunk.length;
    while (this.bytes - (this.chunks[0]?.length ?? 0) >= this.limitBytes) {
      const dropped = this.chunks.shift()?.length ?? 0;
      this.bytes -= dropped;
      this.droppedBytes += dropped;
    }
  }

  text(): string {
    return Buffer.concat(this.chunks).toString("utf8");
  }
}
