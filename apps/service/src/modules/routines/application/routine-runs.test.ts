import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../platform/database/database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { PostgresRoutineFindingRepository } from "../adapters/postgres/postgres-routine-finding-repository.js";
import { PostgresRoutineRepository } from "../adapters/postgres/postgres-routine-repository.js";
import { PostgresRoutineRunRepository } from "../adapters/postgres/postgres-routine-run-repository.js";
import { RoutineChanged, RoutineCouldNotStart } from "../domain/routine-events.js";
import type { RoutineRun, RunNowBy } from "../domain/routine-run.js";
import type { Routine } from "../domain/routine.js";
import { RoutineFindingRepository } from "../ports/routine-finding-repository.js";
import { RoutineFindingTasks } from "../ports/routine-finding-tasks.js";
import { RoutinePipelines } from "../ports/routine-pipelines.js";
import { RoutineProjects } from "../ports/routine-projects.js";
import { RoutineRepository } from "../ports/routine-repository.js";
import { RoutineRunRepository } from "../ports/routine-run-repository.js";
import { RoutineRunTasks } from "../ports/routine-run-tasks.js";
import {
  RoutineFindingTasksStandIn,
  RoutinePipelinesStandIn,
  RoutineProjectsStandIn,
  RoutineRunTasksStandIn,
} from "../routines.fixtures.js";
import { RoutineClock } from "./routine-clock.js";
import { RoutineLocks } from "./routine-locks.js";
import { RoutineRunReader } from "./routine-run-reader.js";
import { RoutineRuns } from "./routine-runs.js";
import { Routines, type RoutineChangeAsker } from "./routines.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const THE_USER: RoutineChangeAsker = { by: { kind: "user", user: ANN }, byAgent: false };
const BY_ANN: RunNowBy = { kind: "user", user: ANN };
const LOOK = "Routines' due runs";
/** The day before the first due time of a Routine that is due every day at 06:00. */
const START = new Date(2027, 2, 1, 12, 0);

function dayAt(days: number, hours: number): Date {
  return new Date(2027, 2, 1 + days, hours, 0);
}

const projects = new RoutineProjectsStandIn();
const pipelines = new RoutinePipelinesStandIn();
const findingTasks = new RoutineFindingTasksStandIn();
let database: FreshTestDatabase;
let schedule: ManualSchedule;
let tasks: RoutineRunTasksStandIn;
let app: INestApplication;
let runs: RoutineRuns;
let routine: Routine;
let told: RoutineCouldNotStart[];

function startOffice(testInstance = OfficeTestInstance.OFF) {
  tasks = new RoutineRunTasksStandIn();
  return startTestApplication({
    database,
    providers: [
      { provide: Schedule, useValue: new ManualSchedule() },
      { provide: OfficeTestInstance, useValue: testInstance },
      { provide: RoutineRepository, useClass: PostgresRoutineRepository },
      { provide: RoutineRunRepository, useClass: PostgresRoutineRunRepository },
      { provide: RoutineProjects, useValue: projects },
      { provide: RoutinePipelines, useValue: pipelines },
      { provide: RoutineRunTasks, useValue: tasks },
      { provide: RoutineFindingRepository, useClass: PostgresRoutineFindingRepository },
      { provide: RoutineFindingTasks, useValue: findingTasks },
      EventBus,
      RoutineClock,
      RoutineLocks,
      RoutineRunReader,
      RoutineRuns,
      Routines,
    ],
  });
}

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startOffice());
  schedule = app.get<ManualSchedule>(Schedule);
  runs = app.get(RoutineRuns);
  app.get(RoutineClock).start();
  app.get(EventBus).subscribe(RoutineCouldNotStart, (event) => {
    if (event.routineId === routine.id) told.push(event);
  });
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

beforeEach(async () => {
  schedule.setTime(START);
  told = [];
  tasks.refusal = undefined;
  tasks.cutOff = undefined;
  pipelines.put("chore-default");
  // Only this test's Routine is On.
  await app.get<Database>(DATABASE).execute(sql`delete from routines`);
  routine = await aDailyRoutine();
});

async function aDailyRoutine(): Promise<Routine> {
  const projectId = `project-${randomUUID()}`;
  await app.get<Database>(DATABASE).execute(sql`
    insert into projects (id, name, path, base_branch, mark_label, mark_colour, install_command,
      publishing_mode, default_pipeline, use_project_skills, added_at)
    values (${projectId}, 'App', ${`/repositories/${projectId}`}, 'main', 'A', 'teal', 'npm ci', 'merge', 'full', true, now())`);
  projects.projects.set(projectId, { id: projectId, name: "App", commandKeys: [] });
  const routines = app.get(Routines);
  const added = await routines.add(
    projectId,
    {
      title: "Updates",
      plan: "Update them.",
      definitionOfDone: ["Tests pass."],
      schedule: {
        kind: "days-of-the-week",
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        everyWeeks: 1,
        time: "06:00",
      },
    },
    THE_USER,
  );
  const on = await routines.confirm(added.routine.id, ANN, added.routine.confirmablePartsSavedAt, {
    switchOn: true,
  });
  return on.routine;
}

async function look(at: Date) {
  schedule.setTime(at);
  await schedule.runRepeating(LOOK);
  return kept();
}

/** The Routine's runs as they are kept, newest first. */
async function kept(): Promise<readonly RoutineRun[]> {
  return (await runs.listOf(routine.id)).map(({ run }) => run);
}

function madeOf(routineId: string): string[] {
  return [...tasks.made].flatMap(([id, made]) => (made.routine.id === routineId ? [id] : []));
}

/** Ends the only open Task of the Routine. */
function endTask(): void {
  for (const id of madeOf(routine.id)) tasks.ended.add(id);
}

describe("RoutineRuns", () => {
  it("makes one Task for a due time, and none before it or at the next look", async () => {
    expect(await look(dayAt(1, 5))).toEqual([]);

    const [run, ...others] = await look(dayAt(1, 7));
    expect(await look(dayAt(1, 8))).toHaveLength(1);

    expect(others).toEqual([]);
    expect(run).toMatchObject({ number: 1, dueAt: dayAt(1, 6), dueTimes: 1, ranBy: undefined });
    expect(run?.start).toEqual({ kind: "opened", taskId: madeOf(routine.id)[0] });
    expect(madeOf(routine.id)).toHaveLength(1);
  });

  it("makes one catch-up run of the times that passed while The Office was off", async () => {
    const caughtUp = await look(dayAt(4, 7));

    expect(caughtUp).toMatchObject([{ number: 1, dueAt: dayAt(4, 6), dueTimes: 4 }]);
    expect(madeOf(routine.id)).toHaveLength(1);
  });

  it("counts no time that passed while it was Off", async () => {
    await app.get(Routines).switch(routine.id, false, THE_USER);
    expect(await look(dayAt(2, 7))).toEqual([]);

    await app.get(Routines).switch(routine.id, true, THE_USER);

    expect(await look(dayAt(2, 8))).toEqual([]);
    expect(await look(dayAt(3, 7))).toMatchObject([{ dueTimes: 1 }]);
  });

  it("skips a due run while its last Task is open, naming it, and doesn't make it up", async () => {
    await look(dayAt(1, 7));
    const [taskId] = madeOf(routine.id);

    const [skipped] = await look(dayAt(2, 7));
    endTask();
    const afterItEnded = await look(dayAt(2, 8));
    await look(dayAt(3, 7));

    expect(skipped).toMatchObject({ number: 2, start: { kind: "skipped", openTaskId: taskId } });
    expect(afterItEnded).toHaveLength(2);
    expect(madeOf(routine.id)).toHaveLength(2);
  });

  it("still finds the open Task once more runs were skipped than are kept", async () => {
    await look(dayAt(1, 7));
    for (let day = 2; day <= 54; day += 1) await look(dayAt(day, 7));

    const all = await kept();

    expect(all).toHaveLength(51);
    expect(all.at(-1)).toMatchObject({ number: 1, start: { kind: "opened" } });
    expect(madeOf(routine.id)).toHaveLength(1);
  });

  it("still finds an earlier run's reopened Task once more runs were skipped than are kept", async () => {
    await look(dayAt(1, 7));
    const [reopened = ""] = madeOf(routine.id);
    endTask();
    await look(dayAt(2, 7));
    endTask();
    tasks.ended.delete(reopened);
    for (let day = 3; day <= 55; day += 1) await look(dayAt(day, 7));

    const [last] = await kept();

    expect(last?.start).toEqual({ kind: "skipped", openTaskId: reopened });
    expect(madeOf(routine.id)).toHaveLength(2);
  });

  it.each(["before-making", "after-making"] as const)(
    "takes up a run cut off %s its Task, losing none and making no second",
    async (cutOff) => {
      tasks.cutOff = cutOff;
      const [cut] = await look(dayAt(1, 7));
      expect(cut?.start.kind).toBe("opening");

      const [run, ...others] = await look(dayAt(1, 8));

      expect(others).toEqual([]);
      expect(run?.start.kind).toBe("opened");
      expect(run?.start).toMatchObject({ taskId: madeOf(routine.id)[0] });
      expect(madeOf(routine.id)).toHaveLength(1);
    },
  );

  it("makes no Task while it can't run, and tells once for each reason until a run started", async () => {
    pipelines.put("chore-default", { vacantRoles: ["reviewer"] });
    await look(dayAt(1, 7));
    const [run] = await look(dayAt(2, 7));
    const reason = "Nobody fills the Role reviewer, which its Pipeline names.";
    expect(run?.start).toEqual({
      kind: "could-not-start",
      taskId: undefined,
      reasons: [reason],
    });
    expect(madeOf(routine.id)).toEqual([]);
    expect(told.map(({ reasons }) => reasons)).toEqual([[reason]]);

    pipelines.put("chore-default");
    await look(dayAt(3, 7));
    const [taskId = ""] = madeOf(routine.id);
    await tasks.start(taskId);
    endTask();
    pipelines.put("chore-default", { vacantRoles: ["reviewer"] });
    await look(dayAt(4, 7));

    expect(told).toHaveLength(2);
  });

  it("couldn't start when Work refuses the Start, at once or in the queue", async () => {
    tasks.refusal = ["No desk is set up."];
    const [atOnce] = await look(dayAt(1, 7));
    tasks.refusal = undefined;
    await look(dayAt(2, 7));
    const [taskId = ""] = madeOf(routine.id);
    await tasks.refuseInQueue(taskId, ["Its engine is gone."]);

    const [inTheQueue] = await kept();
    const next = await look(dayAt(3, 7));

    expect(atOnce?.start).toMatchObject({ reasons: ["No desk is set up."] });
    expect(inTheQueue?.start).toEqual({
      kind: "could-not-start",
      taskId,
      reasons: ["Its engine is gone."],
    });
    expect(told).toHaveLength(2);
    expect(next[0]?.start.kind).toBe("opened");
  });

  it("runs now by hand, Off too, moving no due time, and is refused while its Task is open", async () => {
    schedule.setTime(dayAt(1, 5));
    const { run: byHand } = await runs.runNow(routine.id, BY_ANN);
    await expect(runs.runNow(routine.id, BY_ANN)).rejects.toThrow('"Updates", is still open');
    endTask();
    const [due] = await look(dayAt(1, 7));
    endTask();
    await app.get(Routines).switch(routine.id, false, THE_USER);
    const { run: whileOff } = await runs.runNow(routine.id, BY_ANN);

    expect(byHand).toMatchObject({ number: 1, dueAt: dayAt(1, 5), ranBy: BY_ANN });
    expect(due).toMatchObject({ number: 2, dueAt: dayAt(1, 6), dueTimes: 1 });
    expect(whileOff).toMatchObject({ number: 3, start: { kind: "opened" } });
  });

  it("refuses Run now while it isn't confirmed", async () => {
    await app.get(Routines).change(routine.id, { plan: "Another." }, THE_USER);

    await expect(runs.runNow(routine.id, BY_ANN)).rejects.toThrow("confirm them first");
  });

  it("reads its last run and the one whose Task is open, and announces that Task's moves", async () => {
    await look(dayAt(1, 7));
    await look(dayAt(2, 7));
    const [taskId = ""] = madeOf(routine.id);
    const announced: string[] = [];
    app.get(EventBus).subscribe(RoutineChanged, ({ routineId }) => void announced.push(routineId));

    await tasks.move(taskId, { state: "parked", reasons: ["Desk full"] });
    await tasks.move(randomUUID(), { state: "running" });

    expect(announced).toEqual([routine.id]);
    const read = await app.get(Routines).read(routine.id);
    expect(read.runs).toMatchObject({
      last: { run: { number: 2, start: { kind: "skipped" } }, task: { taskId } },
      open: { run: { number: 1 }, task: { status: { state: "parked", reasons: ["Desk full"] } } },
    });
    endTask();
    expect((await app.get(Routines).read(routine.id)).runs.open).toBeUndefined();
  });

  it("runs none on a test instance of The Office", async () => {
    const officeTasks = tasks;
    const { app: instance } = await startOffice(new OfficeTestInstance(true));
    try {
      instance.get<ManualSchedule>(Schedule).setTime(dayAt(1, 7));
      await instance.get(RoutineRuns).runDue();
      await expect(instance.get(RoutineRuns).runNow(routine.id, BY_ANN)).rejects.toThrow(
        "A test instance of The Office runs no Routine.",
      );
    } finally {
      tasks = officeTasks;
      await instance.close();
    }
    expect(await kept()).toEqual([]);
  });
});
