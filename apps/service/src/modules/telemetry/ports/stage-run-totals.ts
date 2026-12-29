import type { StatsStageRun } from "../domain/basic-stats.js";
import type { TaskTokensUsed } from "../domain/estimates.js";

/** The Stage runs Pipelines keeps; the composition root binds it. */
export abstract class StageRunTotals {
  /**
   * Every Stage run started at or after `since`, of any Task, with its tokens and whether its Stage
   * already had a run on the same Task, whenever that one started.
   */
  abstract since(since: Date): Promise<readonly StatsStageRun[]>;

  /** The tokens of each Task's runs since its own moment; a Task with no run since is left out. */
  abstract tokensSince(
    starts: readonly { readonly taskId: string; readonly since: Date }[],
  ): Promise<readonly TaskTokensUsed[]>;
}
