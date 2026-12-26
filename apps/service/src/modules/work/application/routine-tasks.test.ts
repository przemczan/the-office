import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { timeMark } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { FIRST_CLAUDE_CODE_ENGINE, UsageWindowsRead } from "../../engine/index.js";
import { TaskLeftQueue, TaskNotStartedInAutoMode } from "../domain/queue-events.js";
import type { WindowReading } from "../domain/cap-waits.js";
import type { RoutineTaskOpening } from "../domain/routine-task.js";
import { stateChangeCauseWords } from "../domain/state-change.js";
import { RoutineTaskNotStarted, TaskParked, TaskStateChanged } from "../domain/task-events.js";
import { TaskRefused } from "../domain/task-refused.js";
import { DayRecords } from "../ports/day-records.js";
import { TaskRepository } from "../ports/task-repository.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../work-application.fixtures.js";
import { ownProjectsQueue } from "../adapters/postgres/postgres-queue-repository.fixtures.js";
import { AccountWindowsForTests, TaskStageRunsNowForTests } from "../ports/work-ports.fixtures.js";
import { RoutineCapParks } from "./routine-cap-parks.js";
import { FireAlarmService } from "./fire-alarm-service.js";
import { QueueService } from "./queue-service.js";
import { RoutineTaskStandings } from "./routine-task-standings.js";
import { RoutineTasks } from "./routine-tasks.js";
import { StartService } from "./start-service.js";
import { TaskService } from "./task-service.js";

let officeData: string;
/** Its own, as the fire alarm it sounds and the desks its Tasks take are Office-wide. */
let database: FreshTestDatabase;
let work: WorkApplication;
let projectId: string;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-routine-tasks-"));
  database = await freshTestDatabase();
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
  await database.drop();
});

beforeEach(async () => {
  projectId = `project-${randomUUID()}`;
  work = await startWorkApplication(
    officeData,
    [ownProjectsQueue(() => [projectId])],
    database.url,
  );
});

afterEach(async () => {
  await work.app.close();
});

function anOpening(): RoutineTaskOpening {
  return {
    id: randomUUID(),
    task: { title: "Updates", description: "", projectId, priority: "normal", kind: "chore" },
    pipelineId: "quick-fix",
    written: { plan: { plan: "Update them." }, definitionOfDone: ["Tests pass."] },
    autoMode: true,
    run: {
      routineId: randomUUID(),
      title: "Updates",
      number: 12,
      publishing: "waits-for-you",
      usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
    },
    confirmedBy: ANN_LEE,
  };
}

const routineTasks = () => work.app.get(RoutineTasks);
const tasks = () => work.app.get(TaskService);
const startCauses = async (id: string) =>
  (await tasks().stateChangesOf(id))
    .filter(({ to }) => to === "in-progress")
    .map(({ by }) => stateChangeCauseWords(by));

function readFiveHourWindow(fiveHour: WindowReading): void {
  work.app.get(AccountWindowsForTests).reading = {
    readAt: new Date(),
    fiveHour,
    sevenDay: { percentUsed: 0, resetsAt: undefined },
  };
}

/** The window read at `percentUsed`, and the reading announced as Engine announces it. */
async function newReading(percentUsed: number, resetsAt: Date): Promise<void> {
  readFiveHourWindow({ percentUsed, resetsAt });
  const windows = {
    fiveHour: { percentUsed, resetsAt },
    sevenDay: { percentUsed: 0, resetsAt: undefined },
    source: "rate-limit-headers",
  } as const;
  await work.app
    .get(EventBus)
    .publish(new UsageWindowsRead(FIRST_CLAUDE_CODE_ENGINE.id, windows, new Date(), true));
}

/** An Agent Stage of the Task runs on the engine, or a Stage with no session when undefined. */
function runStage(taskId: string, engineId: string | undefined): void {
  work.app.get(TaskStageRunsNowForTests).unfinished.set(taskId, {
    id: randomUUID(),
    number: 1,
    stageName: "Implement",
    threadId: undefined,
    engineId,
  });
}

const queuedOf = async (id: string) =>
  (await work.app.get(QueueService).list()).find(({ taskId }) => taskId === id);

/** Refuses the next Start, as a vacant Role does. */
function refuseStart(reason: string): void {
  work.app.get(StartService).start = () => Promise.reject(new TaskRefused([reason]));
}

describe("a Routine's run's Task", () => {
  it("is made and started by its Routine, once however often it is opened", async () => {
    const opening = anOpening();

    expect(await routineTasks().open(opening)).toEqual({ kind: "opened" });
    expect(await routineTasks().open(opening)).toEqual({ kind: "opened" });

    expect((await tasks().read(opening.id)).state).toBe("in-progress");
    expect(await startCauses(opening.id)).toEqual(["The Office: for the Routine Updates, run 12"]);
    expect(await tasks().inProject(opening.task.projectId)).toHaveLength(1);
  });

  it("stands as Running since its Start, and as gone once no Task has its id", async () => {
    const opening = anOpening();
    await routineTasks().open(opening);

    const standings = await work.app.get(RoutineTaskStandings).ofTasks([opening.id, randomUUID()]);

    expect(standings).toMatchObject([{ taskId: opening.id, status: { state: "running" } }]);
    expect(standings[0]?.startedAt).toBeInstanceOf(Date);
  });

  it("is Done and archived at once by a quiet end, and not among the day's finished Tasks", async () => {
    const [quiet, loud] = [anOpening(), anOpening()];
    const moves: TaskStateChanged[] = [];
    work.app.get(EventBus).subscribe(TaskStateChanged, (event) => void moves.push(event));
    await routineTasks().open(quiet);
    await tasks().completeQuietly(quiet.id);
    await routineTasks().open(loud);
    await tasks().complete(loud.id, []);

    const ended = await tasks().read(quiet.id);
    expect(ended).toMatchObject({
      state: "done",
      archivedBy: { kind: "office" },
      routineRun: { endedQuietly: true },
    });
    expect(ended.archivedAt).toBeInstanceOf(Date);
    expect(
      moves.filter(({ to }) => to === "done").map((move) => [move.taskId, move.quiet]),
    ).toEqual([
      [quiet.id, true],
      [loud.id, false],
    ]);
    const hour = 60 * 60 * 1000;
    const done = await work.app.get(DayRecords).tasksDone({
      start: new Date(Date.now() - hour),
      end: new Date(Date.now() + hour),
    });
    const ids = done.map(({ id }) => id);
    const standings = await work.app.get(RoutineTaskStandings).ofTasks([quiet.id, loud.id]);
    expect(new Map(standings.map((each) => [each.taskId, each.endedQuietly]))).toEqual(
      new Map([
        [quiet.id, true],
        [loud.id, false],
      ]),
    );
    expect(ids).toContain(loud.id);
    expect(ids).not.toContain(quiet.id);
  });

  it("names the user who pressed Run now as who started it", async () => {
    const opening = anOpening();
    await routineTasks().open(opening, ANN_LEE);

    const [cause] = await startCauses(opening.id);
    expect(cause).toContain("Ann Lee");
  });

  it("waits in the queue while the fire alarm is on", async () => {
    const opening = anOpening();
    const alarm = work.app.get(FireAlarmService);
    await alarm.sound("after-tasks");
    try {
      expect(await routineTasks().open(opening)).toEqual({ kind: "opened" });
      expect((await tasks().read(opening.id)).state).toBe("ready");
      const queued = (await work.app.get(QueueService).list()).map(({ taskId }) => taskId);
      expect(queued).toContain(opening.id);
    } finally {
      await alarm.giveAllClear({ hold: [], drop: [] }, ANN_LEE);
    }
  });

  it("waits in the queue at its Routine's cap, though no cap of the engine is set, until the user starts it past it", async () => {
    const opening = anOpening();
    const resetsAt = new Date(Date.now() + 30 * 60 * 1000);
    readFiveHourWindow({ percentUsed: 50, resetsAt });

    await routineTasks().open(opening);

    const queued = (await work.app.get(QueueService).list()).find(
      ({ taskId }) => taskId === opening.id,
    );
    expect(queued?.shortReasons).toEqual([
      `Routine's cap (50% of the 5-hour window) · resets ${timeMark(resetsAt, "short")}`,
    ]);

    await work.app
      .get(StartService)
      .start(opening.id, { onOverlap: undefined, usageCaps: "start-anyway" }, ANN_LEE);

    const started = await tasks().read(opening.id);
    expect(started.state).toBe("in-progress");
    expect(started.routineRun?.usageCapLifted).toBe(true);
  });

  it("starts from the queue once a reading shows its engine under the Routine's cap", async () => {
    const opening = anOpening();
    const resetsAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
    readFiveHourWindow({ percentUsed: 80, resetsAt });
    await routineTasks().open(opening);
    expect((await tasks().read(opening.id)).state).toBe("ready");

    readFiveHourWindow({ percentUsed: 10, resetsAt });
    await work.app.get(QueueService).release();

    expect((await tasks().read(opening.id)).state).toBe("in-progress");
  });

  it("is Dropped and archived when its Start is refused, and stays so when opened again", async () => {
    const opening = anOpening();
    refuseStart("Nobody fills the Role Developer.");
    const refused = { kind: "not-started", reasons: ["Nobody fills the Role Developer."] };

    expect(await routineTasks().open(opening)).toEqual(refused);
    expect(await routineTasks().open(opening)).toEqual(refused);

    const task = await tasks().read(opening.id);
    expect(task.state).toBe("dropped");
    expect(task.archivedAt).toBeDefined();
  });

  it("is Dropped, archived and told as its turn in the queue is refused, not as Auto mode's", async () => {
    const opening = anOpening();
    work.app.get(StartService).start = async () => ({}) as never;
    await routineTasks().open(opening);
    const told: unknown[] = [];
    const events = work.app.get(EventBus);
    events.subscribe(RoutineTaskNotStarted, ({ reasons }) => void told.push(reasons));
    events.subscribe(TaskNotStartedInAutoMode, () => void told.push("auto mode"));

    await events.publish(new TaskLeftQueue(opening.id, "refused", ["Its Pipeline is Broken."]));

    expect(told).toEqual([["Its Pipeline is Broken."]]);
    expect((await tasks().read(opening.id)).archivedAt).toBeDefined();
  });

  it("is left alone when it had started before its later Start was refused", async () => {
    const opening = anOpening();
    await routineTasks().open(opening);

    await work.app
      .get(EventBus)
      .publish(new TaskLeftQueue(opening.id, "refused", ["Its Pipeline is Broken."]));

    expect((await tasks().read(opening.id)).state).toBe("in-progress");
  });
});

/** A started run's Task, its Stage as `runStage` runs it. */
async function runningTask(engineId: string | undefined): Promise<string> {
  const opening = anOpening();
  await routineTasks().open(opening);
  runStage(opening.id, engineId);
  return opening.id;
}

describe("a Routine's running Task whose cap is passed", () => {
  const resetsAt = new Date(Date.now() + 3 * 60 * 60 * 1000);

  it("is Parked with its resume queued, and goes on once a reading shows the use under the cap", async () => {
    const id = await runningTask(FIRST_CLAUDE_CODE_ENGINE.id);
    const parks: TaskParked[] = [];
    work.app.get(EventBus).subscribe(TaskParked, (event) => void parks.push(event));

    await newReading(50, resetsAt);
    expect((await tasks().read(id)).state).toBe("in-progress");

    await newReading(51, resetsAt);

    const parked = await tasks().read(id);
    expect(parked.state).toBe("parked");
    expect(parked.routineRun?.parkedByCap).toBe("resume-queued");
    expect(parks).toMatchObject([{ taskId: id, byRoutineCap: true }]);
    expect((await queuedOf(id))?.shortReasons).toEqual([
      `Routine's cap (50% of the 5-hour window) · resumes ${timeMark(resetsAt, "short")}`,
    ]);

    await newReading(10, resetsAt);

    const resumed = await tasks().read(id);
    expect(resumed.state).toBe("in-progress");
    expect(resumed.routineRun?.parkedByCap).toBeUndefined();
  });

  it("goes on past the cap for the rest of its run once the user resumes it past it", async () => {
    const id = await runningTask(FIRST_CLAUDE_CODE_ENGINE.id);
    await newReading(60, resetsAt);

    await work.app
      .get(StartService)
      .unpark(id, { onOverlap: undefined, usageCaps: "start-anyway" }, ANN_LEE);
    await newReading(70, resetsAt);

    expect((await tasks().read(id)).state).toBe("in-progress");
  });

  it("isn't parked while no Agent Stage runs on the engine, but before the next one starts", async () => {
    const id = await runningTask(undefined);
    await newReading(60, resetsAt);
    expect((await tasks().read(id)).state).toBe("in-progress");

    const parks = work.app.get(RoutineCapParks);
    expect(await parks.holdForRoutineCap(id, FIRST_CLAUDE_CODE_ENGINE.id)).toBe(true);
    expect((await tasks().read(id)).state).toBe("parked");
  });

  it("queues the resume a stop of The Office came before, and never one the user took out", async () => {
    const id = await runningTask(FIRST_CLAUDE_CODE_ENGINE.id);
    await newReading(60, resetsAt);
    await work.app.get(QueueService).takeOut(id);
    const parks = work.app.get(RoutineCapParks);

    await parks.start();
    expect(await queuedOf(id)).toBeUndefined();

    await work.app.get(TaskRepository).update(id, (task) => ({
      task: {
        ...task,
        routineRun: task.routineRun && { ...task.routineRun, parkedByCap: "resume-to-queue" },
      },
      event: new TaskParked(id, "in-progress", [], undefined, true),
    }));
    await parks.start();
    expect(await queuedOf(id)).toBeDefined();
  });
});
