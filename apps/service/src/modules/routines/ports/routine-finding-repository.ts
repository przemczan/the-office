import type { RoutineFinding } from "../domain/routine-finding.js";

/** The findings of each Routine's runs, kept as long as the Routine. */
export abstract class RoutineFindingRepository {
  /** Oldest first, by run and then as found. */
  abstract listOf(routineId: string): Promise<readonly RoutineFinding[]>;
  /** Every run's finding of the Task, oldest first. */
  abstract ofTask(taskId: string): Promise<readonly RoutineFinding[]>;
  /** Keeps the finding, in place of the one its run has by the same key. */
  abstract put(finding: RoutineFinding): Promise<void>;
}
