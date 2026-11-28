import type { ChildProcess } from "node:child_process";

/**
 * A process Node started, as Node knows it (a `ChildProcess` is one): until Node has seen it end,
 * it holds the process open, so Windows gives its id to no other process.
 */
export interface RunningProcess {
  readonly pid?: number | undefined;
  readonly exitCode: number | null;
  readonly signalCode: NodeJS.Signals | null;
}

/**
 * A process The Office started, known apart from a later process given its id: noted by
 * `startedProcess` as `spawn` returns, before the process could start one of its own.
 */
export interface StartedProcess {
  /** Undefined when it failed to start. */
  readonly processId: number | undefined;
  /** When `spawn` returned, in milliseconds since the epoch. */
  readonly startedAt: number;
  /** When Node saw it end, in milliseconds since the epoch; undefined while it runs. */
  readonly endedAt: number | undefined;
}

/** Notes the process as `ProcessTrees` needs it; called right after `spawn` returns. */
export function startedProcess(child: ChildProcess): StartedProcess {
  const startedAt = Date.now();
  let endedAt: number | undefined;
  const ended = (): void => {
    endedAt ??= Date.now();
  };
  child.once("exit", ended);
  return {
    processId: child.pid,
    startedAt,
    get endedAt() {
      // Read inside an earlier `exit` listener, the exit is set before this one has run.
      if (child.exitCode !== null || child.signalCode !== null) ended();
      return endedAt;
    },
  };
}

/**
 * How to end a process together with every process it started, which differs by system. Each ends
 * only processes The Office can tell it started, never one that merely holds an id an ended one
 * had.
 */
export interface ProcessTrees {
  /**
   * Node's spawn option of the same name, for a process whose tree may have to be ended: on Linux
   * it puts the process in a group of its own, which `end` signals as a whole.
   */
  readonly detached: boolean;
  /** How a process `end` ended shows in its `exit` event: SIGKILL on Linux, exit code 1 on Windows. */
  readonly endedExit: { readonly code: number | null; readonly signal: NodeJS.Signals | null };
  /**
   * Ends the process and every process it started, returning once they have ended (an ended
   * process its parent hasn't collected yet counts); a process already gone is no error, and
   * ending one ends what it left running.
   */
  end(process: StartedProcess): Promise<void>;
  /**
   * Ends what a process started with `detached` left running after it ended by itself: on Linux
   * its process group, on Windows its children with every process they started. A process that
   * left nothing is no error. Returns once they have ended, as `end` does.
   */
  endLeftovers(process: StartedProcess): Promise<void>;
  /**
   * Ends every process a running process started, and those they started, leaving the process
   * itself running: for a program The Office doesn't spawn itself, such as the Copilot CLI runtime
   * the SDK starts, whose commands run in groups and sessions of their own and outlive it. On
   * Linux each one found by its parent, with the group it leads; on Windows its children with every
   * process they started, and nothing once Node has seen it end. Returns once they have ended, as
   * `end` does.
   */
  endDescendants(process: RunningProcess): Promise<void>;
}
