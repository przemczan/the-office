import type { StateChange } from "./state-change.js";
import type { Task } from "./task.js";

/** What a run of the Task's Stages shipped, as its Publish kept it. */
export interface PublishedByRoutine {
  readonly kind: "pull-request-opened" | "merged";
  readonly commit: string;
  readonly pullRequestUrl?: string;
}

/** One run of the Task's Stages, by what a Routine's run tells of it. */
export interface RoutineStageRun {
  /** Its Decision on running out of tries while it is open; undefined otherwise. */
  readonly openOutOfTriesDecisionId: string | undefined;
  /** Whether its Decision on the Definition of Done not met is open. */
  readonly definitionOfDoneNotMet: boolean;
  /** Undefined for a run that shipped nothing. */
  readonly published: PublishedByRoutine | undefined;
}

/** Where a Routine's Task stands (spec 2.20, "Runs"); `reasons` say what holds it in the queue. */
export type RoutineTaskStatus =
  | { readonly state: "queued"; readonly reasons: readonly string[] }
  | { readonly state: "ready" }
  | { readonly state: "running" }
  | { readonly state: "waiting-on-you" }
  | { readonly state: "failed" }
  | { readonly state: "paused" }
  /** With no reasons while its resume isn't queued. */
  | { readonly state: "parked"; readonly reasons: readonly string[] }
  | { readonly state: "published"; readonly published: PublishedByRoutine }
  | { readonly state: "done" }
  | { readonly state: "dropped" };

export interface RoutineTaskStanding {
  readonly taskId: string;
  readonly title: string;
  readonly status: RoutineTaskStatus;
  /** Whether it is Done by a quiet end, with nothing published. */
  readonly endedQuietly: boolean;
  /** When it first started; undefined before. */
  readonly startedAt: Date | undefined;
  /** When it was Done or Dropped; undefined while it is open. */
  readonly endedAt: Date | undefined;
  /** Every Stage Thread's tokens so far: input, output and cache writes. */
  readonly tokens: number;
}

/** What a Routine's Task's standing is read from besides the Task. */
export interface RoutineTaskParts {
  /** What holds it in the queue; undefined while it isn't queued. */
  readonly queueReasons: readonly string[] | undefined;
  /** In the order they ran. */
  readonly runs: readonly RoutineStageRun[];
  /** Oldest first. */
  readonly stateChanges: readonly StateChange[];
  readonly tokens: number;
}

export function routineTaskStandingOf(task: Task, parts: RoutineTaskParts): RoutineTaskStanding {
  return {
    taskId: task.id,
    title: task.title,
    status: statusOf(task, parts),
    endedQuietly: task.state === "done" && task.routineRun?.endedQuietly === true,
    startedAt: parts.stateChanges.find(({ to }) => to === "in-progress")?.at,
    endedAt: task.state === "done" || task.state === "dropped" ? task.endedAt : undefined,
    tokens: parts.tokens,
  };
}

function statusOf({ state }: Task, { queueReasons, runs }: RoutineTaskParts): RoutineTaskStatus {
  switch (state) {
    case "done": {
      const published = runs.findLast((run) => run.published)?.published;
      return published ? { state: "published", published } : { state: "done" };
    }
    case "dropped":
      return { state: "dropped" };
    case "in-progress":
      return { state: "running" };
    case "paused":
      return { state: "paused" };
    case "parked":
      return { state: "parked", reasons: queueReasons ?? [] };
    case "waiting-on-you":
      return { state: runs.some(hasFailed) ? "failed" : "waiting-on-you" };
    default:
      return queueReasons ? { state: "queued", reasons: queueReasons } : { state: "ready" };
  }
}

function hasFailed({ openOutOfTriesDecisionId, definitionOfDoneNotMet }: RoutineStageRun): boolean {
  return openOutOfTriesDecisionId !== undefined || definitionOfDoneNotMet;
}
