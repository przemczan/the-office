import type { RoutineRun } from "../domain/routine-run.js";

/**
 * The runs of each Routine; the newest of them are kept, and always its last one with a Task and the
 * one whose Task is open.
 */
export abstract class RoutineRunRepository {
  /** Newest first. */
  abstract listOf(routineId: string): Promise<readonly RoutineRun[]>;
  /** When the Routine was last due, whatever came of it; Run now doesn't move it. */
  abstract lastDueAt(routineId: string): Promise<Date | undefined>;
  /** Every run whose Task is still being opened, oldest first. */
  abstract opening(): Promise<readonly RoutineRun[]>;
  /** Adds the run as its Routine's next number and forgets the oldest past `kept`. */
  abstract add(run: Omit<RoutineRun, "number">, kept: number): Promise<RoutineRun>;
  /** Nothing changes unless the run is still being opened. */
  abstract markOpened(runId: string): Promise<void>;
  abstract markCouldNotStart(runId: string, reasons: readonly string[]): Promise<void>;
  abstract ofTask(taskId: string): Promise<RoutineRun | undefined>;
  /** Whether the reason is news: not the one last told since a run started. */
  abstract tellOnce(routineId: string, reason: string): Promise<boolean>;
  abstract forgetTold(routineId: string): Promise<void>;
}
