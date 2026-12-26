import type { Routine } from "../domain/routine.js";
import type { RunNowBy, RunTaskStanding } from "../domain/routine-run.js";

export interface RoutineRunToOpen {
  /** The id its Task is made with. */
  readonly taskId: string;
  readonly number: number;
  readonly ranBy: RunNowBy | undefined;
}

export type RoutineRunOpened =
  | { readonly kind: "opened" }
  | { readonly kind: "not-started"; readonly reasons: readonly string[] };

/** The Tasks of Routines' runs, which Work makes and starts. */
export abstract class RoutineRunTasks {
  /**
   * Makes the run's Task from the Routine and starts or queues it. Safe to repeat with the same id
   * until it answered.
   */
  abstract open(run: RoutineRunToOpen, routine: Routine): Promise<RoutineRunOpened>;
  /** One of the Tasks that is neither Done nor Dropped; undefined when none is. */
  abstract openAmong(
    taskIds: readonly string[],
  ): Promise<{ readonly id: string; readonly title: string } | undefined>;
  /** Where each of the Tasks stands; none for a Task that is gone. */
  abstract standingsOf(taskIds: readonly string[]): Promise<readonly RunTaskStanding[]>;
  /** The last Handover note the Task's Stages left; undefined when none did. */
  abstract lastHandoverNoteOf(taskId: string): Promise<string | undefined>;
  /** Tells of a Task that moved, or is held in the queue by something else, a run's or not. */
  abstract onMoved(tell: (taskId: string) => Promise<void>): void;
  /** Tells of a Task that started for the first time or anew. */
  abstract onStarted(tell: (taskId: string) => Promise<void>): void;
  /** Tells of a run's Task refused while it was queued, which is Dropped and archived. */
  abstract onNotStarted(tell: (taskId: string, reasons: readonly string[]) => Promise<void>): void;
}
