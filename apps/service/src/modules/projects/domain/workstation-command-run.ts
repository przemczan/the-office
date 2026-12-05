import type { CommandOutcome } from "./command-run.js";

/** A Workstation command an Agent ran on the workstation, as it is recorded (spec §5.5). */
export interface WorkstationCommandRunRecord {
  readonly id: string;
  readonly projectId: string;
  readonly commandLine: string;
  readonly why: string;
  /** The person who asked for it, by their Role's key and name. */
  readonly askedBy: { readonly roleKey: string; readonly name: string };
  /** Who approved it, by name; undefined when it was Allowed. */
  readonly approvedBy: string | undefined;
  readonly threadId: string;
  /** The Task the Thread is on; undefined in a chat. */
  readonly taskId: string | undefined;
  readonly startedAt: Date;
  readonly durationMs: number;
  readonly outcome: CommandOutcome;
  /** Undefined when it never exited by itself. */
  readonly exitCode: number | undefined;
  /** What it printed, masked: the last 64 KB. */
  readonly output: string;
}
