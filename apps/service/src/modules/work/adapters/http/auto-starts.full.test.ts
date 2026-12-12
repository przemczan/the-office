import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { queueSchema, type Initiative, type PlanChange, type Task } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { QueueService } from "../../application/queue-service.js";
import { TaskNotStartedInAutoMode } from "../../domain/queue-events.js";
import { TaskRepository } from "../../ports/task-repository.js";
import { WorkSettings } from "../../ports/work-settings.js";
import { KnownPeopleForTests, WorkSettingsForTests } from "../../ports/work-ports.fixtures.js";
import { initiativesHttp } from "../../initiatives.controller.fixtures.js";
import { MY_PLAN, tasksHttp } from "../../tasks.controller.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../../work-application.fixtures.js";
import { ownProjectsQueue } from "../postgres/postgres-queue-repository.fixtures.js";

let officeData: string;
let work: WorkApplication;
/** The test's own Project: every test file shares the database. */
let projectId: string;
/** Every Task a test makes, dropped after it: started and queued Tasks hold desks for every file. */
const ownIds: string[] = [];
const notStarted: { taskId: string; reasons: readonly string[] }[] = [];

const {
  create,
  proposedTask,
  addDependency,
  readTask,
  saveAndConfirmParts,
  readyTask,
  requestStart,
  finish,
  reasonsOf,
  ownProjectTasks,
  dailyCaps,
  usedToday,
} = tasksHttp(() => ({ work, projectId }));
const { capture, shape, addTask, post } = initiativesHttp(() => work);

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-auto-starts-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  projectId = `project-${randomUUID()}`;
  const settings = new WorkSettingsForTests();
  // Its own Office-wide limit, so lowering it refuses no other file's Start.
  await settings.changeOfficeWideLimit(12);
  work = await startWorkApplication(officeData, [
    { provide: WorkSettings, useValue: settings },
    ownProjectsQueue(() => [projectId]),
    ownProjectTasks(),
  ]);
  work.app.get(EventBus).subscribe(TaskNotStartedInAutoMode, ({ taskId, reasons }) => {
    notStarted.push({ taskId, reasons });
  });
});

afterEach(async () => {
  for (const id of ownIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
  notStarted.length = 0;
  vi.useRealTimers();
  await work.app.close();
});

async function setAutoMode(taskId: string, autoMode: boolean | null): Promise<void> {
  await sendJson(work, "PUT", `/tasks/${taskId}/auto-mode`, { autoMode });
}

/** A planned Task in Auto mode, its parts confirmed, marked Ready by the user as the last step. */
async function readyInAutoMode(
  writing: PlanChange = MY_PLAN,
  autoMode = true,
  blocker?: Task,
): Promise<Task> {
  const task = await proposedTask();
  ownIds.push(task.id);
  await setAutoMode(task.id, autoMode);
  if (blocker) await addDependency(task.id, blocker.id);
  await saveAndConfirmParts(task.id, writing);
  await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, { pipelineId: "quick-fix" });
  await sendJson(work, "POST", `/tasks/${task.id}/ready`);
  return task;
}

async function ownReadyTask(writing: PlanChange = MY_PLAN): Promise<Task> {
  const task = await readyTask(writing);
  ownIds.push(task.id);
  return task;
}

/** One Task in progress and the Office-wide limit lowered to 1, so the next Start only waits. */
async function deskTaken(): Promise<void> {
  const first = await ownReadyTask();
  await requestStart(first.id);
  await sendJson(work, "PUT", "/settings/office-wide-limit", { officeWideLimit: 1 });
}

/** An active Initiative, its one Task left in Backlog in a Project of its own. */
async function activeInitiative(): Promise<Initiative> {
  const initiative = await shape(await capture());
  ownIds.push((await addTask(initiative)).id);
  expect((await post(initiative, "confirm")).status).toBe(200);
  return initiative;
}

async function ownQueue(): Promise<string[]> {
  const queue = queueSchema.parse(await (await sendJson(work, "GET", "/queue")).json());
  return queue.map(({ taskId }) => taskId).filter((taskId) => ownIds.includes(taskId));
}

async function lastCauseOf(taskId: string): Promise<unknown> {
  return (await work.app.get(TaskRepository).stateChangesOf(taskId)).at(-1)?.by;
}

describe("Auto mode starts a Ready Task by itself", () => {
  it("starts a Task marked Ready at once, History naming Auto mode", async () => {
    const task = await readyInAutoMode();

    expect((await readTask(task.id)).state).toBe("in-progress");
    expect(await lastCauseOf(task.id)).toEqual({ kind: "auto-mode", confirmed: [] });
  });

  it("leaves a Task out of Auto mode Ready", async () => {
    const task = await readyInAutoMode(MY_PLAN, false);

    expect((await readTask(task.id)).state).toBe("ready");
    expect(await ownQueue()).toEqual([]);
    expect(notStarted).toEqual([]);
  });

  it("starts a Ready Task when Auto mode is switched on", async () => {
    const task = await ownReadyTask();
    expect((await readTask(task.id)).state).toBe("ready");

    await setAutoMode(task.id, true);

    expect((await readTask(task.id)).state).toBe("in-progress");
  });

  it("starts a Ready Task when its Initiative's switch is turned on", async () => {
    const initiative = await activeInitiative();
    const task = await ownReadyTask();
    await sendJson(work, "PUT", `/initiatives/${initiative.id}/tasks/${task.id}`);
    expect((await readTask(task.id)).state).toBe("ready");

    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });

    expect((await readTask(task.id)).state).toBe("in-progress");
  });

  it("starts a Ready Task as it joins an Initiative in Auto mode", async () => {
    const initiative = await activeInitiative();
    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });
    const task = await ownReadyTask();

    await sendJson(work, "PUT", `/initiatives/${initiative.id}/tasks/${task.id}`);

    expect((await readTask(task.id)).state).toBe("in-progress");
  });

  it("queues a Task a limit holds, and starts it as its turn comes, as queued by Auto mode", async () => {
    await deskTaken();

    const task = await readyInAutoMode();

    expect(await ownQueue()).toEqual([task.id]);
    expect(await reasonsOf(task.id)).toEqual([
      "The Office-wide limit is reached: the only desk is in use.",
    ]);
    await sendJson(work, "PUT", "/settings/office-wide-limit", { officeWideLimit: 12 });
    await work.app.get(QueueService).release();
    expect((await readTask(task.id)).state).toBe("in-progress");
    expect(await lastCauseOf(task.id)).toEqual({
      kind: "queue",
      queuedBy: { kind: "auto-mode" },
    });
  });

  it("queues a Task behind the started Task it overlaps", async () => {
    const overlapping = await ownReadyTask({ ...MY_PLAN, filesToChange: ["src/auth"] });
    await requestStart(overlapping.id);

    const task = await readyInAutoMode({ ...MY_PLAN, filesToChange: ["src/auth/login.ts"] });

    expect(await ownQueue()).toEqual([task.id]);
    expect(await reasonsOf(task.id)).toEqual([
      `Queued behind "${overlapping.title}" until it is Done, Dropped or Parked.`,
    ]);
    await finish(overlapping.id);
    expect((await readTask(task.id)).state).toBe("in-progress");
  });

  it("queues a Task whose blocker isn't Done, until it is", async () => {
    const blocker = await create({ title: "Queue schema" });
    ownIds.push(blocker.id);

    const task = await readyInAutoMode(MY_PLAN, true, blocker);

    expect(await ownQueue()).toEqual([task.id]);
    await sendJson(work, "POST", `/tasks/${blocker.id}/drop`);
    expect((await readTask(task.id)).state).toBe("in-progress");
  });

  describe("with a daily cap", () => {
    beforeEach(() => {
      // Midday on the service's clock, so midnight is never within the hour of a Start here.
      vi.useFakeTimers({ toFake: ["Date"] });
      const now = new Date();
      vi.setSystemTime(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12));
    });

    it("queues a Task the cap holds, and never starts it past the cap", async () => {
      await dailyCaps({ dailyTokens: 200_000 });
      usedToday(190_000);

      const task = await readyInAutoMode({ ...MY_PLAN, estimatedTokens: 60_000 });

      expect((await readTask(task.id)).state).toBe("ready");
      expect(await ownQueue()).toEqual([task.id]);
    });
  });

  it("leaves a refused Task Ready, with the reasons told", async () => {
    work.app.get(KnownPeopleForTests).vacant.add("developer");

    const task = await readyInAutoMode();

    expect((await readTask(task.id)).state).toBe("ready");
    expect(await ownQueue()).toEqual([]);
    expect(notStarted).toEqual([
      {
        taskId: task.id,
        reasons: [
          "Nobody holds Implements, which Implement needs: choose who holds it in Settings › Duties first.",
        ],
      },
    ]);
  });

  it("leaves a queued Task Ready, with the reasons told, when Start refuses it as its turn comes", async () => {
    await deskTaken();
    const task = await readyInAutoMode();
    expect(await ownQueue()).toEqual([task.id]);
    work.app.get(KnownPeopleForTests).vacant.add("developer");
    await sendJson(work, "PUT", "/settings/office-wide-limit", { officeWideLimit: 12 });

    await work.app.get(QueueService).release();

    expect((await readTask(task.id)).state).toBe("ready");
    expect(await ownQueue()).toEqual([]);
    expect(notStarted).toEqual([
      {
        taskId: task.id,
        reasons: [
          "Nobody holds Implements, which Implement needs: choose who holds it in Settings › Duties first.",
        ],
      },
    ]);
  });

  it("doesn't queue a Task the user took out of the queue again on its own", async () => {
    await deskTaken();
    const task = await readyInAutoMode();
    await sendJson(work, "DELETE", `/queue/${task.id}`);
    await sendJson(work, "PUT", "/settings/office-wide-limit", { officeWideLimit: 12 });

    await work.app.get(QueueService).release();

    expect(await ownQueue()).toEqual([]);
    expect((await readTask(task.id)).state).toBe("ready");
  });

  it("leaves a queued Task queued when Auto mode is switched off", async () => {
    await deskTaken();
    const task = await readyInAutoMode();
    await setAutoMode(task.id, false);

    expect(await ownQueue()).toEqual([task.id]);
  });
});
