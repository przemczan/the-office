import type { NotTheCodes, TaskCiFailure } from "../domain/task-ci-failure.js";

/**
 * The failed CI runs Tasks were made for, which the Projects module keeps (its `CiFailures`). A port
 * rather than that module itself, as Projects is below Work: the composition root binds it.
 */
export abstract class TaskCiFailures {
  /** Undefined for a Task no failed CI run opened. */
  abstract ofTask(taskId: string): Promise<TaskCiFailure | undefined>;
  /** Keeps why the Task's failure isn't the code's, once the Task is Dropped for it, and tells. */
  abstract reportNotTheCodes(taskId: string, why: NotTheCodes): Promise<void>;
}
