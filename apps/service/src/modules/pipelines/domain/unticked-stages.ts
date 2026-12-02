import { isPublishStage, type Stage } from "./stage.js";
import type { StageOutcome } from "./stage-run.js";

/**
 * How a Stage left unticked when a Publish a branch Task was made ends as the walk reaches it
 * (spec 2.3.1, "Skipping"): at once, Skipped, running nothing; the walk follows its routes.
 */
export const LEFT_UNTICKED: StageOutcome = {
  status: "done",
  summary: "Left unticked when the Task was made.",
  skipped: true,
};

/** What the walk reads of a Task to know which of its Stages were left unticked. */
export interface TaskWithTicks {
  readonly publishBranch?: { readonly skippedStageKeys: readonly string[] } | undefined;
}

/**
 * The keys of the Stages among `stages` left unticked when the Task was made: none but a Publish a
 * branch Task's, and never a Publish Stage's, which always runs.
 */
export function untickedStageKeys(
  task: TaskWithTicks,
  stages: readonly Stage[],
): ReadonlySet<string> {
  const unticked = new Set(task.publishBranch?.skippedStageKeys ?? []);
  if (unticked.size === 0) return unticked;
  return new Set(
    stages
      .filter((stage) => unticked.has(stage.key) && !isPublishStage(stage))
      .map(({ key }) => key),
  );
}
