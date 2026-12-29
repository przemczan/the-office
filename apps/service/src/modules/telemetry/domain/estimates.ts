import {
  countedTokens,
  isShown,
  type StatsProjectFilter,
  type StatsTokens,
} from "./basic-stats.js";

/** The ranges of Estimates against tokens used, by when a Task was Done (spec 2.11.2). */
export type EstimatesRange = "30d" | "90d" | "all";

const DAY_MS = 24 * 60 * 60 * 1000;

/** When the range starts; undefined for all of the time there is. */
export function estimatesSince(range: EstimatesRange, now: Date): Date | undefined {
  if (range === "all") return undefined;
  return new Date(now.getTime() - (range === "30d" ? 30 : 90) * DAY_MS);
}

/** A done Task, with the Usage estimate its latest Start kept; undefined when it kept none. */
export interface StatsDoneTask {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  readonly pipelineId: string | undefined;
  readonly estimate:
    | {
        readonly startedAt: Date;
        readonly basis: EstimateBasis | { readonly source: "none" };
        readonly engines: readonly { readonly tokens: number }[];
      }
    | undefined;
}

/** Learnt from so many earlier Tasks, or the Planner's own. */
export type EstimateBasis =
  { readonly source: "history"; readonly tasks: number } | { readonly source: "planner" };

export interface EstimatedTask {
  readonly taskId: string;
  readonly title: string;
  readonly projectId: string;
  readonly pipelineId: string | undefined;
  readonly startedAt: Date;
  readonly estimatedTokens: number;
  readonly basis: EstimateBasis;
}

export interface LeftOutTasks {
  readonly pipelineId: string | undefined;
  /** Started before The Office began keeping estimates. */
  readonly startedBefore: number;
  readonly noEstimate: number;
}

/**
 * The done Tasks the filter shows, apart: those whose estimate has tokens to compare, the smallest
 * first, and how many of each Pipeline's have none.
 */
export function estimatedTasksOf(
  done: readonly StatsDoneTask[],
  filter: StatsProjectFilter,
): { readonly tasks: readonly EstimatedTask[]; readonly leftOut: readonly LeftOutTasks[] } {
  const tasks: EstimatedTask[] = [];
  const leftOut = new Map<string | undefined, LeftOutTasks>();
  for (const { estimate, ...task } of done) {
    if (!isShown(task.projectId, filter)) continue;
    const estimatedTokens = (estimate?.engines ?? []).reduce((sum, { tokens }) => sum + tokens, 0);
    if (estimate && estimate.basis.source !== "none" && estimatedTokens > 0) {
      const { basis, startedAt } = estimate;
      tasks.push({ ...task, startedAt, estimatedTokens, basis });
      continue;
    }
    const { pipelineId } = task;
    const counted = leftOut.get(pipelineId) ?? { pipelineId, startedBefore: 0, noEstimate: 0 };
    const why = estimate ? "noEstimate" : "startedBefore";
    leftOut.set(pipelineId, { ...counted, [why]: counted[why] + 1 });
  }
  return {
    tasks: tasks.toSorted(
      (one, other) =>
        one.estimatedTokens - other.estimatedTokens || one.taskId.localeCompare(other.taskId),
    ),
    leftOut: [...leftOut.values()],
  };
}

export interface TaskTokensUsed {
  readonly taskId: string;
  readonly tokens: StatsTokens;
}

/** Counted tokens by Task. */
export function usedTokensByTask(used: readonly TaskTokensUsed[]): ReadonlyMap<string, number> {
  return new Map(used.map(({ taskId, tokens }) => [taskId, countedTokens(tokens)]));
}
