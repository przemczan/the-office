import type { BackgroundError } from "../domain/background-run.js";
import type { ToolCall } from "../domain/tool-call.js";
import type { ToolEvent } from "../domain/tool-event.js";
import type { ToolFile } from "../domain/tool-files.js";

/** What one background run runs. */
export interface BackgroundProgram {
  readonly runId: string;
  readonly files: readonly ToolFile[];
  /** The path of the file that starts, among `files`. */
  readonly file: string;
  /** Given to the tool one after another, in this order. */
  readonly events: readonly ToolEvent[];
}

/** The Office's side of a run: what the tool's code reaches, and nothing else. */
export interface BackgroundOffice {
  /** Answers a call, or throws `ToolCallRefused`. */
  answer(call: ToolCall): Promise<unknown>;
  /** A line the tool logged, as long as it wrote it. */
  log(line: string): void;
}

export type BackgroundEnd =
  | { readonly kind: "done" }
  | { readonly kind: "failed"; readonly error: BackgroundError }
  /** `signal` aborted. */
  | { readonly kind: "stopped" };

/** No container could be started, through no fault of the tool: the run waits, and is tried again. */
export class ContainersUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContainersUnavailable";
  }
}

/** The containers background runs are kept apart in (spec §2.19, "Its isolation"), one a run. */
export abstract class BackgroundContainers {
  /** Fetches what a run starts from, once a user first allows a background part. */
  abstract prepare(): Promise<void>;

  /**
   * Runs the program to its end, within its time and memory, and leaves nothing of it running.
   * Throws `ContainersUnavailable` when it never started.
   */
  abstract run(
    program: BackgroundProgram,
    office: BackgroundOffice,
    signal: AbortSignal,
  ): Promise<BackgroundEnd>;

  /** Removes the containers an earlier start of The Office left. */
  abstract removeLeftovers(): Promise<void>;
}
