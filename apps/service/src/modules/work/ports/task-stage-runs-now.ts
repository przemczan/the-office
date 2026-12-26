/** A Task's Stage run that hasn't ended. */
export interface UnfinishedStageRun {
  readonly id: string;
  readonly number: number;
  readonly stageName: string;
  /** Its Agent Stage's Thread; undefined for a Script Stage's run and before it opens one. */
  readonly threadId: string | undefined;
  /** The engine its Agent Stage's session runs on; undefined as `threadId` is. */
  readonly engineId: string | undefined;
}

/**
 * Which Tasks' Stage runs haven't ended, which the Pipelines module keeps. A port rather than that
 * module itself, because Pipelines calls Work: the composition root binds it.
 */
export abstract class TaskStageRunsNow {
  /** Each of `taskIds` with a run that has no outcome yet, by Task id; the others left out. */
  abstract unfinishedOf(
    taskIds: readonly string[],
  ): Promise<ReadonlyMap<string, UnfinishedStageRun>>;
}
