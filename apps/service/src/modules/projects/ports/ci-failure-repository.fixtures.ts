import { NO_CI_WORKFLOW_STANDING, type CiWorkflowStanding } from "../domain/ci-failure.js";
import type { CiFailure, CiWorkflowOnBranch, NotTheCodes } from "../domain/ci-failure-record.js";
import type { FailedCiJob } from "../domain/ci-failure-task.js";
import { CiFailureRepository, type KeptWorkflowStanding } from "./ci-failure-repository.js";

/** The failed CI runs and standings in memory, as Postgres keeps them. */
export class CiFailureRepositoryForTests extends CiFailureRepository {
  readonly failures = new Map<string, CiFailure>();
  readonly standings = new Map<string, CiWorkflowStanding>();

  async record(failure: CiFailure, standing: CiWorkflowStanding): Promise<boolean> {
    const known = await this.ofRuns(failure.projectId, [failure.runId]);
    if (known.some(({ attempt }) => attempt === failure.attempt)) return false;
    this.failures.set(failure.id, failure);
    this.standings.set(keyOf(failure), standing);
    return true;
  }

  async release(failure: CiFailure): Promise<void> {
    if (this.failures.get(failure.id)?.outcome !== "claimed") return;
    for (const { id, taskId } of this.failures.values()) {
      if (taskId === failure.taskId) this.failures.delete(id);
    }
    const standing = await this.standingOf(failure);
    this.standings.set(keyOf(failure), {
      ...standing,
      tasksSincePass: Math.max(0, standing.tasksSincePass - 1),
    });
  }

  async markOpened(id: string, jobs: readonly FailedCiJob[] | null): Promise<void> {
    const failure = this.failures.get(id);
    if (failure) this.failures.set(id, { ...failure, jobs, outcome: "opened" });
  }

  async markNotTheCodes(taskId: string, notTheCodes: NotTheCodes): Promise<void> {
    for (const failure of await this.ofTask(taskId)) {
      if (failure.outcome === "opened" || failure.outcome === "claimed") {
        this.failures.set(failure.id, { ...failure, notTheCodes });
      }
    }
  }

  async claimed(projectId: string): Promise<readonly CiFailure[]> {
    return this.inOrder().filter(
      (failure) => failure.projectId === projectId && failure.outcome === "claimed",
    );
  }

  async ofRuns(projectId: string, runIds: readonly number[]): Promise<readonly CiFailure[]> {
    return this.inOrder().filter(
      (failure) => failure.projectId === projectId && runIds.includes(failure.runId),
    );
  }

  async ofRunsInProjects(
    runIds: ReadonlyMap<string, readonly number[]>,
  ): Promise<readonly CiFailure[]> {
    return this.inOrder().filter(({ projectId, runId }) => runIds.get(projectId)?.includes(runId));
  }

  async ofTask(taskId: string): Promise<readonly CiFailure[]> {
    return this.inOrder().filter((failure) => failure.taskId === taskId);
  }

  async lastWithTask(workflow: CiWorkflowOnBranch): Promise<CiFailure | undefined> {
    return this.inOrder().findLast(
      (failure) =>
        keyOf(failure) === keyOf(workflow) &&
        (failure.outcome === "claimed" || failure.outcome === "opened"),
    );
  }

  async standingOf(workflow: CiWorkflowOnBranch): Promise<CiWorkflowStanding> {
    return this.standings.get(keyOf(workflow)) ?? NO_CI_WORKFLOW_STANDING;
  }

  async standingsOf(projectId: string): Promise<readonly KeptWorkflowStanding[]> {
    return [...this.standings].flatMap(([key, standing]) => {
      const [ofProject = "", workflowId = "", branchGroup] = key.split("\0");
      if (ofProject !== projectId) return [];
      return {
        workflow: {
          projectId,
          workflowId,
          branchGroup: branchGroup === "tags" ? ("tags" as const) : ("base-branch" as const),
        },
        standing,
      };
    });
  }

  async saveStanding(workflow: CiWorkflowOnBranch, standing: CiWorkflowStanding): Promise<void> {
    this.standings.set(keyOf(workflow), standing);
  }

  private inOrder(): CiFailure[] {
    return [...this.failures.values()].toSorted(
      (one, other) =>
        one.recordedAt.getTime() - other.recordedAt.getTime() || one.runNumber - other.runNumber,
    );
  }
}

function keyOf({ projectId, workflowId, branchGroup }: CiWorkflowOnBranch): string {
  return [projectId, workflowId, branchGroup].join("\0");
}
