import type { TaskStages, TaskTrace } from "../domain/task-stages.js";

/** Where each Task's own Stages are kept. */
export abstract class TaskStagesRepository {
  /** Saves them in place of any the Task had. */
  abstract save(taskStages: TaskStages): Promise<void>;

  abstract find(taskId: string): Promise<TaskStages | undefined>;

  /** Those of the Tasks that have their own Stages, by the Tasks' ids, in no particular order. */
  abstract findAll(taskIds: readonly string[]): Promise<readonly TaskStages[]>;

  /** Every Task's, done and dropped ones included. */
  abstract list(): Promise<readonly TaskStages[]>;

  /** Saves the trace the Task's walks join. */
  abstract saveTrace(taskId: string, trace: TaskTrace): Promise<void>;

  abstract remove(taskId: string): Promise<void>;
}
