import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ownProjectsQueue } from "../adapters/postgres/postgres-queue-repository.fixtures.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { runWithToolBehind, toolBehind } from "../../../platform/events/tool-behind.js";
import { TaskLeftQueue, TaskQueued } from "../domain/queue-events.js";
import { TaskParked, TaskResumed, TaskStarted } from "../domain/task-events.js";
import { TaskRefused } from "../domain/task-refused.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { WorkSettingsForTests } from "../ports/work-ports.fixtures.js";
import { WorkSettings } from "../ports/work-settings.js";
import { tasksHttp } from "../tasks.controller.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../work-application.fixtures.js";
import { ParkService } from "./park-service.js";
import { QueueService } from "./queue-service.js";
import { StartService } from "./start-service.js";
import { TaskParks } from "./task-parks.js";
import { TaskService } from "./task-service.js";

let officeData: string;
let work: WorkApplication;
let projectId: string;
const startedIds: string[] = [];

const { create, readyTask } = tasksHttp(() => ({ work, projectId }));

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-park-service-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  projectId = `project-${randomUUID()}`;
  const settings = new WorkSettingsForTests();
  await settings.changeOfficeWideLimit(1);
  work = await startWorkApplication(officeData, [
    { provide: WorkSettings, useValue: settings },
    ownProjectsQueue(() => [projectId]),
    tasksHttp(() => ({ work, projectId })).ownProjectTasks(),
  ]);
});

afterEach(async () => {
  for (const id of startedIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
  await work.app.close();
});

const tasks = () => work.app.get(TaskService);
const parking = () => work.app.get(ParkService);
const starting = () => work.app.get(StartService);

async function startedTask(): Promise<string> {
  const task = await readyTask();
  startedIds.push(task.id);
  await starting().start(task.id, { onOverlap: "start-anyway" }, ANN_LEE);
  return task.id;
}

/** A Ready Task queued behind the started one, the Office-wide limit being 1. */
async function queuedTask(): Promise<string> {
  const task = await readyTask();
  startedIds.push(task.id);
  const queueing = await starting().start(task.id, { onOverlap: "start-anyway" }, ANN_LEE);
  expect(queueing.kind).toBe("queued");
  return task.id;
}

describe("a Start asked for in a Thread a Shelf tool started", () => {
  it("is told within the call, and one the queue makes just after its Task left the queue", async () => {
    const told: unknown[] = [];
    work.app.get(EventBus).subscribeToEveryEvent((event) => {
      if (
        event instanceof TaskStarted ||
        event instanceof TaskQueued ||
        event instanceof TaskLeftQueue
      ) {
        told.push([event.constructor, event.taskId, toolBehind()]);
      }
    });
    const tool = { toolId: "tool-1", questionId: "question-1", name: "Morning report", version: 3 };

    const [first, second] = await runWithToolBehind(tool, async () => [
      await startedTask(),
      await queuedTask(),
    ]);
    await parking().park(first!, [], ANN_LEE);

    expect(told).toEqual([
      [TaskStarted, first, tool],
      [TaskQueued, second, tool],
      [TaskLeftQueue, second, undefined],
      [TaskStarted, second, undefined],
    ]);
  });
});

describe("Park and Unpark", () => {
  it("holds a started Task Parked, tells Pipelines, and lets a queued Task start in its place", async () => {
    const parkedId = await startedTask();
    const queuedId = await queuedTask();

    const parked = await parking().park(parkedId, [], ANN_LEE);

    expect(parked.state).toBe("parked");
    expect(work.published.some((event) => event instanceof TaskParked)).toBe(true);
    expect((await tasks().read(queuedId)).state).toBe("in-progress");
    expect((await work.app.get(QueueService).list()).map(({ taskId }) => taskId)).toEqual([]);
  });

  it("refuses Park while a Publish runs, and for a Task that hasn't started", async () => {
    const id = await startedTask();
    work.app.get(TaskParks).register(async () => ["A Publish is running."]);
    const refused = await parking()
      .park(id, [], ANN_LEE)
      .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(TaskRefused);
    expect((refused as TaskRefused).reasons).toEqual(["A Publish is running."]);
    expect((await tasks().read(id)).state).toBe("in-progress");

    work.app.get(TaskParks).register(async () => []);
    const ready = await readyTask();
    await expect(parking().park(ready.id, [], ANN_LEE)).rejects.toBeInstanceOf(TaskRefused);
  });

  it("queues the resume of a Parked Task that waits for a Task, and starts it when that Task is Done", async () => {
    const id = await startedTask();
    const blocker = await create({ title: "Unblock it" });

    await parking().park(id, [blocker.id], ANN_LEE);

    const queue = await work.app.get(QueueService).list();
    expect(queue.map(({ taskId }) => taskId)).toEqual([id]);
    expect((await tasks().read(id)).blockedBy).toEqual([blocker.id]);

    await tasks().removeDependency(id, blocker.id);

    expect((await tasks().read(id)).state).toBe("in-progress");
    expect(work.published.some((event) => event instanceof TaskResumed)).toBe(true);
  });

  it("refuses a Resume of a Parked Task, and an Unpark of a Task that isn't Parked", async () => {
    const id = await startedTask();
    await expect(starting().unpark(id, { onOverlap: undefined }, ANN_LEE)).rejects.toBeInstanceOf(
      TaskRefused,
    );
    await parking().park(id, [], ANN_LEE);
    await expect(tasks().resume(id, ANN_LEE)).rejects.toBeInstanceOf(TaskRefused);
  });

  it("unparks at once when nothing holds the resume, and queues it behind a full desk", async () => {
    const id = await startedTask();
    await parking().park(id, [], ANN_LEE);

    const unparked = await starting().unpark(id, { onOverlap: undefined }, ANN_LEE);
    expect(unparked.kind).toBe("started");
    expect((await tasks().read(id)).state).toBe("in-progress");

    await parking().park(id, [], ANN_LEE);
    const occupant = await startedTask();
    expect(occupant).toBeDefined();
    const queued = await starting().unpark(id, { onOverlap: undefined }, ANN_LEE);
    expect(queued.kind).toBe("queued");
    expect((await tasks().read(id)).state).toBe("parked");
  });
});
