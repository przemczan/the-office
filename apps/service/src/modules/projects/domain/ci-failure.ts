import type { CiRunStatus } from "./ci-run.js";

/** How many Tasks in a row one Workflow and branch gets before The Office stops and notifies. */
export const CI_FAILURE_TASKS_IN_A_ROW = 3;

/**
 * What may start a run that counts. An allowlist: pull_request_target, workflow_run or
 * issue_comment runs carry an outsider's content and still name the base branch.
 */
const COUNTED_TRIGGERS: ReadonlySet<string> = new Set([
  "push",
  "schedule",
  "workflow_dispatch",
  "release",
]);

/** The base branch, or every tag as one: a Workflow has one open Task for each. */
export type CiBranchGroup = "base-branch" | "tags";

/** Which run of a Workflow it is: its number, then its attempt, each growing. */
export interface CiRunOrder {
  readonly number: number;
  readonly attempt: number;
}

/** What of a CI run these rules read. */
export interface CiFailureRun extends CiRunOrder {
  readonly trigger: string;
  readonly branch: string | null;
  readonly status: CiRunStatus;
  /** When this attempt started; null when the code host doesn't say. */
  readonly startedAt: Date | null;
  readonly updatedAt: Date;
}

/** Whether `run` is a later run of the Workflow than `other`, or a later attempt of the same. */
export function isNewerRun(run: CiRunOrder, other: CiRunOrder): boolean {
  return run.number === other.number ? run.attempt > other.attempt : run.number > other.number;
}

/**
 * Where a run counts by its trigger and branch name: on the base branch, on a tag once the code
 * host confirms one of that name at the run's commit, or nowhere.
 */
export function countedOn(
  { trigger, branch }: Pick<CiFailureRun, "trigger" | "branch">,
  baseBranch: string,
): "base-branch" | "tag-to-confirm" | undefined {
  if (!COUNTED_TRIGGERS.has(trigger) || branch === null) return undefined;
  return branch === baseBranch ? "base-branch" : "tag-to-confirm";
}

/** Whether the run failed (never cancelled, skipped or unknown) after the setting was switched on. */
export function failedSince({ status, updatedAt }: CiFailureRun, since: Date): boolean {
  return status === "failed" && updatedAt.getTime() >= since.getTime();
}

/** How a Workflow stands on a branch group, as stored. */
export interface CiWorkflowStanding {
  /** The newest run that passed; null when none is known. */
  readonly lastPassed: (CiRunOrder & { readonly commit: string; readonly at: Date }) | null;
  /** The newest failed run recorded, which only a newer pass clears; null when none is. */
  readonly lastFailed: CiRunOrder | null;
  /** The Tasks made since the last pass, Dropped ones included. */
  readonly tasksSincePass: number;
  /** When the user was told it stopped at the limit; null when not since the last pass. */
  readonly limitNotifiedAt: Date | null;
}

/** The newer of two runs; the one known when the other isn't. */
export function newerRunOf(run: CiRunOrder, known: CiRunOrder | null): CiRunOrder {
  const { number, attempt } = known !== null && isNewerRun(known, run) ? known : run;
  return { number, attempt };
}

export const NO_CI_WORKFLOW_STANDING: CiWorkflowStanding = {
  lastPassed: null,
  lastFailed: null,
  tasksSincePass: 0,
  limitNotifiedAt: null,
};

/**
 * The standing once `run` passed: the count starts again only when it is newer than every failure
 * recorded, as an old run passing on a re-run says nothing of the newer ones. Undefined when a
 * newer pass is known already.
 */
export function afterPass(
  standing: CiWorkflowStanding,
  run: CiFailureRun & { readonly commit: string },
): CiWorkflowStanding | undefined {
  if (standing.lastPassed && !isNewerRun(run, standing.lastPassed)) return undefined;
  const lastPassed = {
    number: run.number,
    attempt: run.attempt,
    commit: run.commit,
    at: run.updatedAt,
  };
  if (standing.lastFailed && !isNewerRun(run, standing.lastFailed)) {
    return { ...standing, lastPassed };
  }
  return { ...standing, lastPassed, tasksSincePass: 0, limitNotifiedAt: null };
}

/** The last Task made for the Workflow on the branch group, and what became of its fix. */
export type LastCiFailureTask = { readonly taskId: string } & (
  | { readonly standing: "open" }
  /** Done, its pull request not merged yet. */
  | { readonly standing: "landing" }
  | { readonly standing: "landed"; readonly runHoldsFix: boolean }
  /** Dropped, or Done with nothing landed, such as a pull request closed without merging. */
  | { readonly standing: "ended-without-fix"; readonly endedAt: Date }
);

/** What a failed run that counts comes to. */
export type CiFailureDecision =
  | { readonly kind: "passed-since" }
  | { readonly kind: "join"; readonly taskId: string }
  | { readonly kind: "over-limit"; readonly notify: boolean }
  | { readonly kind: "open" };

/** Decides a failed run that counts: the first rule that holds, in the order of spec §2.1.1. */
export function decideCiFailure(
  run: CiFailureRun,
  standing: CiWorkflowStanding,
  lastTask: LastCiFailureTask | undefined,
): CiFailureDecision {
  if (standing.lastPassed && isNewerRun(standing.lastPassed, run)) return { kind: "passed-since" };
  if (lastTask && !isNewFailureAfter(lastTask, run)) {
    return { kind: "join", taskId: lastTask.taskId };
  }
  if (standing.tasksSincePass >= CI_FAILURE_TASKS_IN_A_ROW) {
    return { kind: "over-limit", notify: standing.limitNotifiedAt === null };
  }
  return { kind: "open" };
}

/** Whether the run failed past what the last Task did, rather than showing the same failure again. */
function isNewFailureAfter(lastTask: LastCiFailureTask, { startedAt }: CiFailureRun): boolean {
  switch (lastTask.standing) {
    case "open":
    case "landing":
      return false;
    case "landed":
      return lastTask.runHoldsFix;
    case "ended-without-fix":
      return startedAt !== null && startedAt.getTime() > lastTask.endedAt.getTime();
  }
}
