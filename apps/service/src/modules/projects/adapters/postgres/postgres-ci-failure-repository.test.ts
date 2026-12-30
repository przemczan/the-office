import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { NO_CI_WORKFLOW_STANDING, type CiWorkflowStanding } from "../../domain/ci-failure.js";
import type { CiFailure } from "../../domain/ci-failure-record.js";
import { aCiFailure } from "../../domain/ci-failure.fixtures.js";
import { PostgresCiFailureRepository } from "./postgres-ci-failure-repository.js";

const JOBS = [{ name: "test", failedSteps: ["Run npm test"] }];

let app: INestApplication;
let repository: PostgresCiFailureRepository;
/** Each test's own Project: every test shares the database. */
let projectId: string;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresCiFailureRepository],
  }));
  repository = app.get(PostgresCiFailureRepository);
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  projectId = `project-${randomUUID()}`;
});

function aFailure(runNumber: number, fields: Partial<CiFailure> = {}): CiFailure {
  return aCiFailure(runNumber, { projectId, ...fields });
}

function standingWith(tasksSincePass: number): CiWorkflowStanding {
  return { ...NO_CI_WORKFLOW_STANDING, tasksSincePass };
}

describe("PostgresCiFailureRepository", () => {
  it("records a run's attempt once for two at once, the loser changing nothing", async () => {
    const one = aFailure(1);
    const other = aFailure(1);

    const recorded = await Promise.all([
      repository.record(one, standingWith(1)),
      repository.record(other, standingWith(2)),
    ]);

    expect(recorded.toSorted()).toEqual([false, true]);
    const winner = recorded[0] ? one : other;
    expect(await repository.ofRuns(projectId, [one.runId])).toEqual([winner]);
    expect(await repository.standingOf(one)).toEqual(standingWith(recorded[0] ? 1 : 2));
    expect(await repository.record(aFailure(1, { attempt: 2 }), standingWith(2))).toBe(true);
  });

  it("reads the failures of several Projects' runs, none of a run asked of another Project", async () => {
    const own = aFailure(1);
    const others = aFailure(1, { projectId: `other-${randomUUID()}` });
    await repository.record(own, standingWith(1));
    await repository.record(others, standingWith(1));

    const ofBoth = await repository.ofRunsInProjects(
      new Map([
        [projectId, [own.runId]],
        [others.projectId, [others.runId]],
      ]),
    );
    const ofOne = await repository.ofRunsInProjects(
      new Map([
        [projectId, [own.runId]],
        [others.projectId, []],
      ]),
    );

    expect(ofBoth.map(({ id }) => id).toSorted()).toEqual([own.id, others.id].toSorted());
    expect(ofOne).toEqual([own]);
    expect(await repository.ofRunsInProjects(new Map())).toEqual([]);
  });

  it("gives a claim back with those that joined it, and its Task no longer counts", async () => {
    const claimed = aFailure(2);
    await repository.record(aFailure(1, { outcome: "opened" }), standingWith(1));
    await repository.record(claimed, standingWith(2));
    await repository.record(
      aFailure(3, { outcome: "joined", taskId: claimed.taskId }),
      standingWith(2),
    );

    await repository.release(claimed);
    // Given back already: it counts down once.
    await repository.release(claimed);

    const kept = await repository.ofRuns(projectId, [1001, 1002, 1003]);
    expect(kept.map(({ runNumber }) => runNumber)).toEqual([1]);
    expect(await repository.standingOf(claimed)).toEqual(standingWith(1));
  });

  it("marks a claimed failure opened, with its jobs, and then never gives it back", async () => {
    const failure = aFailure(1);
    await repository.record(failure, standingWith(1));
    expect(await repository.claimed(projectId)).toEqual([failure]);

    await repository.markOpened(failure.id, JOBS);
    await repository.release(failure);

    expect(await repository.claimed(projectId)).toEqual([]);
    expect(await repository.ofTask(failure.taskId ?? "")).toEqual([
      { ...failure, outcome: "opened", jobs: JOBS },
    ]);
  });

  it("keeps why it isn't the code's on the failure the Task was opened for alone", async () => {
    const taskId = randomUUID();
    const opened = aFailure(1, { taskId, outcome: "opened" });
    const joined = aFailure(2, { taskId, outcome: "joined", jobs: JOBS });
    await repository.record(joined, standingWith(1));
    await repository.record(opened, standingWith(1));
    const why = { reason: "The runner's disk was full.", toDo: "Clear the runner's disk." };

    await repository.markNotTheCodes(taskId, why);

    expect(await repository.ofTask(taskId)).toEqual([{ ...opened, notTheCodes: why }, joined]);
  });

  it("finds the failure the Workflow's last Task was made for, on that branch group alone", async () => {
    const last = aFailure(2, { outcome: "opened" });
    for (const failure of [
      last,
      aFailure(1, { outcome: "opened" }),
      aFailure(3, { outcome: "joined", taskId: last.taskId }),
      aFailure(4, { outcome: "over-limit", taskId: null }),
      aFailure(5, { branchGroup: "tags", branch: "v1.0.0" }),
      aFailure(6, { workflowId: "workflow-other" }),
    ]) {
      await repository.record(failure, standingWith(1));
    }

    expect(await repository.lastWithTask(last)).toEqual(last);
    expect(await repository.lastWithTask({ ...last, workflowId: "none" })).toBeUndefined();
  });

  it("keeps a Workflow's standing whole on each branch group", async () => {
    const onBase = aFailure(1);
    const standing: CiWorkflowStanding = {
      lastPassed: {
        number: 7,
        attempt: 2,
        commit: "a".repeat(40),
        at: new Date("2026-12-01T09:00:00Z"),
      },
      lastFailed: { number: 9, attempt: 1 },
      tasksSincePass: 3,
      limitNotifiedAt: new Date("2026-12-01T11:00:00Z"),
    };
    expect(await repository.standingOf(onBase)).toEqual(NO_CI_WORKFLOW_STANDING);

    await repository.saveStanding(onBase, standing);
    expect(await repository.standingOf(onBase)).toEqual(standing);
    expect(await repository.standingOf({ ...onBase, branchGroup: "tags" })).toEqual(
      NO_CI_WORKFLOW_STANDING,
    );
    const { workflowId } = onBase;
    const onTags = { projectId, workflowId, branchGroup: "tags" } as const;
    await repository.saveStanding(onTags, NO_CI_WORKFLOW_STANDING);
    const kept = await repository.standingsOf(projectId);
    expect(kept).toHaveLength(2);
    expect(kept).toEqual(
      expect.arrayContaining([
        { workflow: { projectId, workflowId, branchGroup: onBase.branchGroup }, standing },
        { workflow: onTags, standing: NO_CI_WORKFLOW_STANDING },
      ]),
    );
    expect(await repository.standingsOf(`${projectId}-other`)).toEqual([]);

    await repository.saveStanding(onBase, NO_CI_WORKFLOW_STANDING);
    expect(await repository.standingOf(onBase)).toEqual(NO_CI_WORKFLOW_STANDING);
  });
});
