import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DATABASE, type Database } from "../../../platform/database/database.js";
import { ownProjectsQueue } from "../adapters/postgres/postgres-queue-repository.fixtures.js";
import { tasks, type UsageEstimateAtStartRow } from "../adapters/postgres/work.schema.js";
import {
  AccountWindowRatiosForTests,
  UsageHistoryForTests,
  WorkSettingsForTests,
} from "../ports/work-ports.fixtures.js";
import { DoneTaskEstimates } from "./done-task-estimates.js";
import { WorkSettings } from "../ports/work-settings.js";
import { tasksHttp } from "../tasks.controller.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../work-application.fixtures.js";

let officeData: string;
let work: WorkApplication;
let settings: WorkSettingsForTests;
/** The test's own Project: every test file shares the database. */
let projectId: string;
/** Started and queued Tasks hold desks and places for every test file, so each is dropped. */
const ownIds: string[] = [];

const { estimatedTask, requestStart, addDependency, finish, readTask, ownProjectTasks } = tasksHttp(
  () => ({ work, projectId }),
);

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "usage-estimate-at-start-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  projectId = `project-${randomUUID()}`;
  // The settings of the test's own: every test file's Starts and estimates read the stored ones.
  settings = new WorkSettingsForTests();
  await settings.changeOfficeWideLimit(12);
  work = await startWorkApplication(officeData, [
    { provide: WorkSettings, useValue: settings },
    ownProjectsQueue(() => [projectId]),
    ownProjectTasks(),
  ]);
  work.app.get(AccountWindowRatiosForTests).windowRatios = {
    fiveHour: 0.0001,
    sevenDay: 0.00001,
  };
  work.app.get(UsageHistoryForTests).officeDollarsPerToken = 0.00001;
});

afterEach(async () => {
  for (const id of ownIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
  await work.app.close();
});

async function ownEstimatedTask(estimatedTokens: number): Promise<string> {
  const { id } = await estimatedTask(estimatedTokens);
  ownIds.push(id);
  return id;
}

/** The Usage estimate the Task's row keeps from its last Start; null before it starts. */
async function estimateAtStart(taskId: string): Promise<UsageEstimateAtStartRow | null> {
  const [row] = await work.app
    .get<Database>(DATABASE)
    .select({ estimate: tasks.usageEstimateAtStart })
    .from(tasks)
    .where(eq(tasks.id, taskId));
  return row?.estimate ?? null;
}

/** When it started, as its row keeps it, between the two moments around its Start. */
function startedBetween(estimate: UsageEstimateAtStartRow | null, from: Date, to: Date): void {
  const startedAt = new Date(estimate?.startedAt ?? Number.NaN).getTime();
  expect(startedAt).toBeGreaterThanOrEqual(from.getTime());
  expect(startedAt).toBeLessThanOrEqual(to.getTime());
}

/** The Planner's estimate as the Office-wide ratios and cost weigh it on the Claude Code engine. */
function plannersEstimate(tokens: number) {
  return {
    basis: { source: "planner" },
    engines: [
      {
        engineId: "claude-code",
        tokens,
        windows: { fiveHour: tokens * 0.0001, sevenDay: tokens * 0.00001 },
        cost: tokens * 0.00001,
      },
    ],
  };
}

describe("The Usage estimate at start", () => {
  it("is saved as the Task starts, with when it started and the measures ticked", async () => {
    const taskId = await ownEstimatedTask(90_000);
    const before = new Date();

    expect(await estimateAtStart(taskId)).toBeNull();
    expect((await requestStart(taskId)).status).toBe(200);

    const estimate = await estimateAtStart(taskId);
    expect(estimate).toMatchObject({
      ...plannersEstimate(90_000),
      measures: ["tokens", "fiveHourWindow"],
    });
    startedBetween(estimate, before, new Date());
  });

  it("is saved as a queued Task's turn comes and the release starts it", async () => {
    const blocker = await ownEstimatedTask(10_000);
    const taskId = await ownEstimatedTask(50_000);
    await addDependency(taskId, blocker);
    await requestStart(taskId);
    const queuedWith = await estimateAtStart(taskId);
    await requestStart(blocker);
    const before = new Date();

    await finish(blocker);

    expect(queuedWith).toBeNull();
    expect((await readTask(taskId)).state).toBe("in-progress");
    const estimate = await estimateAtStart(taskId);
    expect(estimate).toMatchObject(plannersEstimate(50_000));
    startedBetween(estimate, before, new Date());
  });

  it("is overwritten by the next Start once the Task is started over", async () => {
    const taskId = await ownEstimatedTask(90_000);
    await requestStart(taskId);
    const first = await estimateAtStart(taskId);
    await sendJson(work, "POST", `/tasks/${taskId}/pause`);
    await sendJson(work, "POST", `/tasks/${taskId}/start-over`, {
      to: "ready",
      resetBranch: false,
    });
    work.app.get(UsageHistoryForTests).officeDollarsPerToken = 0.00002;
    const before = new Date();

    expect((await requestStart(taskId)).status).toBe(200);

    const second = await estimateAtStart(taskId);
    expect(first?.engines[0]?.cost).toBeCloseTo(0.9);
    expect(second?.engines[0]?.cost).toBeCloseTo(1.8);
    startedBetween(second, before, new Date());
  });

  it("is given with the Task once it is Done, by when it was", async () => {
    const taskId = await ownEstimatedTask(90_000);
    await requestStart(taskId);
    const kept = await estimateAtStart(taskId);
    const estimates = work.app.get(DoneTaskEstimates);
    const ours = async (since?: Date) =>
      (await estimates.doneSince(since)).filter((task) => task.taskId === taskId);

    expect(await ours()).toEqual([]);
    await finish(taskId);

    const startedAt = new Date(kept?.startedAt ?? Number.NaN);
    expect(await ours()).toMatchObject([
      { projectId, estimate: { ...plannersEstimate(90_000), startedAt } },
    ]);
    expect(await ours(startedAt)).toHaveLength(1);
    expect(await ours(new Date(Date.now() + 60_000))).toEqual([]);
    expect((await estimates.keptSince())?.getTime()).toBeLessThanOrEqual(startedAt.getTime());
  });

  it("is saved with no measure ticked, its measures empty", async () => {
    await settings.changeUsageMeasures([]);
    const taskId = await ownEstimatedTask(90_000);

    await requestStart(taskId);

    expect(await estimateAtStart(taskId)).toMatchObject({
      ...plannersEstimate(90_000),
      measures: [],
    });
  });
});
