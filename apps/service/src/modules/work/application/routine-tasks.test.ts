import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { TaskLeftQueue, TaskNotStartedInAutoMode } from "../domain/queue-events.js";
import type { RoutineTaskOpening } from "../domain/routine-task.js";
import { stateChangeCauseWords } from "../domain/state-change.js";
import { RoutineTaskNotStarted } from "../domain/task-events.js";
import { TaskRefused } from "../domain/task-refused.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { startWorkApplication, type WorkApplication } from "../work-application.fixtures.js";
import { ownProjectsQueue } from "../adapters/postgres/postgres-queue-repository.fixtures.js";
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
