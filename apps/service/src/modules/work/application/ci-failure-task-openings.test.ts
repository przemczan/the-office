import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CiFailureTasks, type NewCiFailureTask } from "../../projects/index.js";
import type { FireAlarm } from "../domain/fire-alarm.js";
import { FIRE_ALARM_OFF } from "../domain/fire-alarm.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { FireAlarmRepository } from "../ports/fire-alarm-repository.js";
import { TaskThreadsForTests, WorkSettingsForTests } from "../ports/work-ports.fixtures.js";
import { WorkSettings } from "../ports/work-settings.js";
import { startWorkApplication, type WorkApplication } from "../work-application.fixtures.js";
import { AttachmentService } from "./attachment-service.js";
import { CI_LOG_FILE_NAME } from "./ci-failure-task-openings.js";
import { PlanningService } from "./planning-service.js";
import { TaskService } from "./task-service.js";

let officeData: string;
let work: WorkApplication;
let settings: WorkSettingsForTests;
let alarm: FireAlarm;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-ci-failure-tasks-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  settings = new WorkSettingsForTests();
  alarm = FIRE_ALARM_OFF;
  work = await startWorkApplication(officeData, [
    { provide: WorkSettings, useValue: settings },
    { provide: FireAlarmRepository, useValue: { read: async () => alarm } },
  ]);
});

afterEach(async () => {
  await work.app.close();
});

function aFailedRunsTask(fields: Partial<NewCiFailureTask> = {}): NewCiFailureTask {
  return {
    id: randomUUID(),
    projectId: `project-${randomUUID()}`,
    title: "Verify fails on main",
    description: "The CI run failed.",
    log: "the log",
    autoMode: false,
    createdBy: { userId: "user-1", name: "Ann Lee" },
    ...fields,
  };
}

const open = (task: NewCiFailureTask) => work.app.get(CiFailureTasks).open(task);
const read = (id: string) => work.app.get(TaskService).read(id);
const startedOn = (id: string) =>
  work.app.get(TaskThreadsForTests).started.filter(({ taskId }) => taskId === id);
const attachmentsOf = (taskId: string) =>
  work.app.get(AttachmentService).listOf({ kind: "task", taskId });

describe("a failed CI run's Task", () => {
  it("is a Bug made by The Office with the id given, its log attached and its Planner at work", async () => {
    const given = aFailedRunsTask();

    await open(given);

    expect(await read(given.id)).toMatchObject({
      title: "Verify fails on main",
      description: "The CI run failed.",
      kind: "bug",
      priority: "normal",
      state: "planning",
      createdByTheOffice: true,
    });
    expect((await attachmentsOf(given.id)).map(({ name }) => name)).toEqual([CI_LOG_FILE_NAME]);
    expect(startedOn(given.id)).toHaveLength(1);
  });

  it.each([
    { autoMode: true, remembered: false },
    { autoMode: false, remembered: true },
  ])(
    "has Auto mode $autoMode of its own, the remembered default $remembered neither used nor changed",
    async ({ autoMode, remembered }) => {
      await settings.changeAutoMode(remembered);
      const given = aFailedRunsTask({ autoMode });

      await open(given);

      expect((await read(given.id)).ownAutoMode).toBe(autoMode);
      expect(await settings.autoMode()).toBe(remembered);
    },
  );

  it("has no Attachment when no log could be read", async () => {
    const given = aFailedRunsTask({ log: null });

    await open(given);

    expect(await attachmentsOf(given.id)).toEqual([]);
    expect((await read(given.id)).state).toBe("planning");
  });

  it("isn't made while the fire alarm is on, and is once it is off", async () => {
    const given = aFailedRunsTask();
    alarm = { on: true, since: new Date(), way: "after-tasks" };

    await expect(open(given)).rejects.toThrow("The fire alarm is on.");
    expect(await work.app.get(TaskService).find(given.id)).toBeUndefined();

    alarm = FIRE_ALARM_OFF;
    await open(given);
    expect((await read(given.id)).state).toBe("planning");
  });

  it("stays in Backlog with its log when planning can't start", async () => {
    work.app.get(TaskThreadsForTests).failure = new Error("No engine is signed in.");
    const given = aFailedRunsTask({ autoMode: true });

    await open(given);

    expect(await read(given.id)).toMatchObject({ state: "backlog", ownAutoMode: true });
    expect(await attachmentsOf(given.id)).toHaveLength(1);
  });
});

describe("opening a failed CI run's Task again", () => {
  it("finishes one a restart left in Backlog with nothing else done", async () => {
    const given = aFailedRunsTask({ autoMode: true });
    await work.app
      .get(TaskService)
      .create(
        { title: given.title, projectId: given.projectId, priority: "normal", kind: "bug" },
        ANN_LEE,
        undefined,
        { createdByTheOffice: true },
        given.id,
      );

    await open(given);

    expect(await read(given.id)).toMatchObject({ state: "planning", ownAutoMode: true });
    expect(await attachmentsOf(given.id)).toHaveLength(1);
    expect(startedOn(given.id)).toHaveLength(1);
  });

  it("starts the Planner on one a restart left in Planning with nobody planning it", async () => {
    const given = aFailedRunsTask({ log: null });
    const tasks = work.app.get(TaskService);
    await tasks.create(
      { title: given.title, projectId: given.projectId, priority: "normal", kind: "bug" },
      ANN_LEE,
      undefined,
      {},
      given.id,
    );
    await work.app.get(PlanningService).startPlanningInThread(given.id, ANN_LEE);

    await open(given);

    expect(startedOn(given.id)).toHaveLength(1);
  });

  it("neither attaches the log nor starts the Planner twice, nor undoes the user's Auto mode", async () => {
    const given = aFailedRunsTask();
    await open(given);
    await work.app.get(TaskService).setAutoMode(given.id, true, ANN_LEE);

    await open(given);

    expect((await read(given.id)).ownAutoMode).toBe(true);
    expect(await attachmentsOf(given.id)).toHaveLength(1);
    expect(startedOn(given.id)).toHaveLength(1);
  });

  it.each(["dropped", "moved back to Backlog"])("leaves one %s as it is", async (how) => {
    const given = aFailedRunsTask();
    await open(given);
    if (how === "dropped") await work.app.get(TaskService).drop(given.id, ANN_LEE);
    else await work.app.get(PlanningService).backToBacklog(given.id, ANN_LEE);
    const left = await read(given.id);

    await open(given);

    expect(await read(given.id)).toEqual(left);
    expect(startedOn(given.id)).toHaveLength(1);
  });
});

describe("where a failed CI run's Task stands", () => {
  it("is open, then Dropped with when, and unknown for no Task", async () => {
    const maker = work.app.get(CiFailureTasks);
    const given = aFailedRunsTask();
    await open(given);
    expect(await maker.standingOf(given.id)).toEqual({ state: "open" });

    await work.app.get(TaskService).drop(given.id, ANN_LEE);

    expect(await maker.standingOf(given.id)).toEqual({
      state: "dropped",
      endedAt: expect.any(Date) as Date,
    });
    expect(await maker.standingOf(randomUUID())).toBeUndefined();
    expect(await maker.titlesOf([given.id, randomUUID()])).toEqual(
      new Map([[given.id, given.title]]),
    );
  });
});
