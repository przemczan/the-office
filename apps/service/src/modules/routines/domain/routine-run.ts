import type { RunFinding } from "./routine-finding.js";
import type { Routine, RoutineUser } from "./routine.js";
import { nextDueTimes } from "./schedule.js";

/** Who pressed Run now: a user, or a person of The Office in their session. */
export type RunNowBy =
  | { readonly kind: "user"; readonly user: RoutineUser }
  | { readonly kind: "person"; readonly roleKey: string; readonly name: string };

/** One time a Routine was due, or was run by hand (spec 2.20, "A due run"). */
export interface RoutineRun {
  readonly id: string;
  readonly routineId: string;
  /** From 1 within its Routine. */
  readonly number: number;
  /** When it was due; for Run now, when it was pressed. */
  readonly dueAt: Date;
  /** How many due times it stands for: over 1 for a catch-up run. */
  readonly dueTimes: number;
  /** Undefined for a run that came due. */
  readonly ranBy: RunNowBy | undefined;
  readonly start: RoutineRunStart;
}

/** What came of starting a run; how an `opened` one goes on is its Task's to say. */
export type RoutineRunStart =
  /** Its Task's id is chosen, and the Task may be made or not: opening it again is safe. */
  | { readonly kind: "opening"; readonly taskId: string }
  | { readonly kind: "opened"; readonly taskId: string }
  | { readonly kind: "skipped"; readonly openTaskId: string }
  | {
      readonly kind: "could-not-start";
      /** Its Task, when one was made and Dropped again. */
      readonly taskId: string | undefined;
      readonly reasons: readonly string[];
    };

/** Where a run's Task stands; `reasons` say what holds its Start or its resume in the queue. */
export type RunTaskStatus =
  | { readonly state: "queued" | "parked"; readonly reasons: readonly string[] }
  | {
      readonly state:
        "ready" | "running" | "waiting-on-you" | "failed" | "paused" | "done" | "dropped";
    }
  | {
      readonly state: "published";
      readonly published: {
        readonly kind: "pull-request-opened" | "merged";
        readonly commit: string;
        readonly pullRequestUrl?: string;
      };
    };

export interface RunTaskStanding {
  readonly taskId: string;
  readonly title: string;
  readonly status: RunTaskStatus;
  /** Whether it is Done by a quiet end, with nothing published. */
  readonly endedQuietly: boolean;
  /** When it first started; undefined before. */
  readonly startedAt: Date | undefined;
  /** When it was Done or Dropped; undefined while it is open. */
  readonly endedAt: Date | undefined;
  readonly tokens: number;
}

/** A run with the Task it is about, which for a Skipped one is the Task it found open. */
export interface RoutineRunRead {
  readonly run: RoutineRun;
  /** Undefined when it made none, or its Task is gone. */
  readonly task: RunTaskStanding | undefined;
  /** In the order found. */
  readonly findings: readonly RunFinding[];
}

/** What a quiet end came to (spec 2.20, "Runs"); undefined for a run that didn't end quietly. */
export function quietResultOf({
  run,
  task,
  findings,
}: RoutineRunRead): "nothing-found" | "findings" | undefined {
  if (run.start.kind === "skipped" || !task?.endedQuietly) return undefined;
  return findings.length > 0 ? "findings" : "nothing-found";
}

/** Whether the run's Task ended Done, so what it looked at counts as looked at. */
export function endedDone({ run, task }: RoutineRunRead): boolean {
  return (
    run.start.kind === "opened" &&
    (task?.status.state === "done" || task?.status.state === "published")
  );
}

/** The Task the run is about: its own, or the one it was Skipped for. */
export function taskIdOf({ start }: RoutineRun): string | undefined {
  return start.kind === "skipped" ? start.openTaskId : start.taskId;
}

/** The Task the run made; undefined for one that made none. */
export function madeTaskIdOf({ start }: RoutineRun): string | undefined {
  return start.kind === "skipped" ? undefined : start.taskId;
}

/** The due times of a Routine that passed with no run: the latest, and how many there are. */
export interface PassedDueTimes {
  readonly latest: Date;
  readonly count: number;
}

/**
 * What passed since the Routine was switched on, its schedule was saved or it was last due,
 * whichever is latest; undefined while nothing did, or while it is Off.
 */
export function passedDueTimes(
  { schedule, scheduleSavedAt, onSince }: Routine,
  lastDueAt: Date | undefined,
  now: Date,
): PassedDueTimes | undefined {
  if (!onSince) return undefined;
  const since = [onSince, scheduleSavedAt, ...(lastDueAt ? [lastDueAt] : [])].reduce(
    (latest, each) => (each > latest ? each : latest),
  );
  let passed: PassedDueTimes | undefined;
  for (let from = since; ;) {
    const [due] = nextDueTimes(schedule, scheduleSavedAt, from, 1);
    if (!due || due > now) return passed;
    passed = { latest: due, count: (passed?.count ?? 0) + 1 };
    from = due;
  }
}
