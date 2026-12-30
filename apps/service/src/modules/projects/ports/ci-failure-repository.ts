import type { CiWorkflowStanding } from "../domain/ci-failure.js";
import type { CiFailure, CiWorkflowOnBranch, NotTheCodes } from "../domain/ci-failure-record.js";
import type { FailedCiJob } from "../domain/ci-failure-task.js";

/** How one Workflow stands on a branch group. */
export interface KeptWorkflowStanding {
  readonly workflow: CiWorkflowOnBranch;
  readonly standing: CiWorkflowStanding;
}

/** Where the failed CI runs that count, and how each Workflow stands on a branch, are kept. */
export abstract class CiFailureRepository {
  /**
   * Keeps the failure and its Workflow's standing after it, both or neither: true when it was new,
   * false, changing nothing, when its run and attempt are kept already.
   */
  abstract record(failure: CiFailure, standing: CiWorkflowStanding): Promise<boolean>;

  /**
   * Gives back a claimed failure whose Task was never made, with those that joined it, to be decided
   * again: its Task no longer counts.
   */
  abstract release(failure: CiFailure): Promise<void>;

  /** A claimed failure's Task is made whole; `jobs` as the code host gave them. */
  abstract markOpened(id: string, jobs: readonly FailedCiJob[] | null): Promise<void>;

  /** Keeps why the failure the Task was opened for isn't the code's. */
  abstract markNotTheCodes(taskId: string, why: NotTheCodes): Promise<void>;

  /** The Project's claimed failures, oldest first. */
  abstract claimed(projectId: string): Promise<readonly CiFailure[]>;

  /** The failures kept of these runs of the Project, every attempt. */
  abstract ofRuns(projectId: string, runIds: readonly number[]): Promise<readonly CiFailure[]>;

  /** `ofRuns` for the runs of several Projects, by the Project's id, in one read. */
  abstract ofRunsInProjects(
    runIds: ReadonlyMap<string, readonly number[]>,
  ): Promise<readonly CiFailure[]>;

  /** The failure the Task was opened for, then those that joined it, in the order recorded. */
  abstract ofTask(taskId: string): Promise<readonly CiFailure[]>;

  /** The failure the last Task for the Workflow on the branch was opened or claimed for. */
  abstract lastWithTask(workflow: CiWorkflowOnBranch): Promise<CiFailure | undefined>;

  /** `NO_CI_WORKFLOW_STANDING` when nothing is kept. */
  abstract standingOf(workflow: CiWorkflowOnBranch): Promise<CiWorkflowStanding>;

  /** Every standing kept of the Project's Workflows, in one read. */
  abstract standingsOf(projectId: string): Promise<readonly KeptWorkflowStanding[]>;

  abstract saveStanding(workflow: CiWorkflowOnBranch, standing: CiWorkflowStanding): Promise<void>;
}
