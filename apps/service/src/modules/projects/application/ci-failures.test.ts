import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { NO_CI_WORKFLOW_STANDING, type CiRunOrder } from "../domain/ci-failure.js";
import { CiFailureNotTheCodes, CiFailuresChanged } from "../domain/ci-failure-events.js";
import { aCiFailure } from "../domain/ci-failure.fixtures.js";
import { CiFailureRepositoryForTests } from "../ports/ci-failure-repository.fixtures.js";
import { CiFailures } from "./ci-failures.js";

const taskId = randomUUID();
const first = aCiFailure(1, { taskId, outcome: "opened" });
const joined = aCiFailure(3, { taskId, outcome: "joined" });

let repository: CiFailureRepositoryForTests;
let published: DomainEvent[];
let failures: CiFailures;

beforeEach(async () => {
  repository = new CiFailureRepositoryForTests();
  const events = new EventBus();
  published = [];
  events.subscribeToEveryEvent((event) => void published.push(event));
  failures = new CiFailures(repository, events);
  await repository.record(first, NO_CI_WORKFLOW_STANDING);
  await repository.record(joined, NO_CI_WORKFLOW_STANDING);
});

/** Run `order` is the Workflow's newest that passed. */
async function passed(order: CiRunOrder) {
  const lastPassed = { ...order, commit: "a".repeat(40), at: new Date("2026-12-01T12:00:00Z") };
  await repository.saveStanding(first, { ...NO_CI_WORKFLOW_STANDING, lastPassed });
  return lastPassed;
}

describe("the failed CI runs of a Task", () => {
  it("are the one it was opened for, then those that joined it", async () => {
    expect(await failures.ofTask(taskId)).toEqual({ runs: [first, joined], passedSince: null });
    expect(await failures.ofTask(randomUUID())).toBeUndefined();
  });

  it("have passed since only once a run newer than every one of them did", async () => {
    await passed({ number: 2, attempt: 1 });
    expect((await failures.ofTask(taskId))?.passedSince).toBeNull();

    const lastPassed = await passed({ number: 3, attempt: 2 });
    expect((await failures.ofTask(taskId))?.passedSince).toEqual(lastPassed);
  });
});

describe("a failure reported as not the code's", () => {
  const why = { reason: "The runner's disk was full.", toDo: "Clear the runner's disk." };

  it("is kept on the one the Task was opened for, and told", async () => {
    await failures.reportNotTheCodes(taskId, why);

    expect((await failures.ofTask(taskId))?.runs).toEqual([{ ...first, notTheCodes: why }, joined]);
    expect(published).toEqual([expect.any(CiFailureNotTheCodes), expect.any(CiFailuresChanged)]);
    expect(published[0]).toMatchObject({
      projectId: "tools",
      taskId,
      run: { workflow: "Verify", branch: "main", runNumber: 1, url: first.url },
      why,
    });
  });

  it("is refused for a Task no failed CI run opened", async () => {
    await expect(failures.reportNotTheCodes(randomUUID(), why)).rejects.toThrow(
      "No failed CI run opened the Task",
    );
    expect(published).toEqual([]);
  });
});
