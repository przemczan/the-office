import type { CiBranchGroup, CiRunOrder } from "./ci-failure.js";
import type { FailedCiJob } from "./ci-failure-task.js";

/**
 * What came of a failed run that counts: `claimed` until its Task is made whole, then `opened`;
 * `joined` to the Task made before; or no Task, as a newer run passed or the limit was reached.
 */
export type CiFailureOutcome = "claimed" | "opened" | "joined" | "passed-since" | "over-limit";

/** Whose standing it is: a Project's Workflow, on the base branch or on tags. */
export interface CiWorkflowOnBranch {
  readonly projectId: string;
  /** The code host's own id of the Workflow. */
  readonly workflowId: string;
  readonly branchGroup: CiBranchGroup;
}

/** Why a failure isn't the code's, as the Planner reported it, and what the user has to do. */
export interface NotTheCodes {
  readonly reason: string;
  readonly toDo: string;
}

/** A failed CI run that counts, as The Office keeps it; the code host's words in it are masked. */
export interface CiFailure extends CiWorkflowOnBranch {
  readonly id: string;
  readonly runId: number;
  readonly attempt: number;
  readonly runNumber: number;
  readonly workflow: string;
  /** The branch's or tag's name. */
  readonly branch: string;
  readonly commit: string;
  readonly url: string;
  /** Null when the code host didn't say which jobs failed. */
  readonly jobs: readonly FailedCiJob[] | null;
  readonly outcome: CiFailureOutcome;
  /** The Task it opened or joined; null when it has none. */
  readonly taskId: string | null;
  readonly notTheCodes: NotTheCodes | null;
  readonly recordedAt: Date;
}

/** Which run of its Workflow a failure is. */
export function orderOf({ runNumber, attempt }: CiFailure): CiRunOrder {
  return { number: runNumber, attempt };
}
