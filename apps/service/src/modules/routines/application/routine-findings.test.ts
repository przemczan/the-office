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
import { PostgresRoutineFindingRepository } from "../adapters/postgres/postgres-routine-finding-repository.js";
import { PostgresRoutineRepository } from "../adapters/postgres/postgres-routine-repository.js";
import { PostgresRoutineRunRepository } from "../adapters/postgres/postgres-routine-run-repository.js";
import { MOST_OPENED_BY_A_RUN } from "../domain/routine-finding.js";
import type { RunNowBy } from "../domain/routine-run.js";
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
import { RoutineBriefs } from "./routine-briefs.js";
import { RoutineFindings, type FindingAsked } from "./routine-findings.js";
import { RoutineLocks } from "./routine-locks.js";
import { RoutineRunReader } from "./routine-run-reader.js";
import { RoutineRuns } from "./routine-runs.js";
import { Routines, type RoutineChangeAsker } from "./routines.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const THE_USER: RoutineChangeAsker = { by: { kind: "user", user: ANN }, byAgent: false };
const BY_ANN: RunNowBy = { kind: "user", user: ANN };
const START = new Date(2027, 2, 1, 12, 0);

const projects = new RoutineProjectsStandIn();
const pipelines = new RoutinePipelinesStandIn();
const findingTasks = new RoutineFindingTasksStandIn();
let database: FreshTestDatabase;
let schedule: ManualSchedule;
let tasks: RoutineRunTasksStandIn;
let app: INestApplication;
let runs: RoutineRuns;
let routine: Routine;
let findings: RoutineFindings;

function startOffice() {
  tasks = new RoutineRunTasksStandIn();
  return startTestApplication({
    database,
    providers: [
      { provide: Schedule, useValue: new ManualSchedule() },
      { provide: RoutineRepository, useClass: PostgresRoutineRepository },
      { provide: RoutineRunRepository, useClass: PostgresRoutineRunRepository },
      { provide: RoutineProjects, useValue: projects },
      { provide: RoutinePipelines, useValue: pipelines },
      { provide: RoutineRunTasks, useValue: tasks },
      { provide: RoutineFindingRepository, useClass: PostgresRoutineFindingRepository },
      { provide: RoutineFindingTasks, useValue: findingTasks },
      EventBus,
      RoutineBriefs,
      RoutineFindings,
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
  findings = app.get(RoutineFindings);
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

beforeEach(async () => {
  schedule.setTime(START);
  pipelines.put("chore-default");
  routine = await aRoutine();
});

async function aRoutine(): Promise<Routine> {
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

/** Runs the Routine by hand and gives its Task, the one before ended Done with nothing published. */
async function aRun(): Promise<string> {
  const open = (await runs.listOf(routine.id))[0]?.task?.taskId;
  if (open !== undefined) tasks.endQuietly(open);
  const { task } = await runs.runNow(routine.id, BY_ANN);
  return task?.taskId ?? "";
}

function aFinding(changes: Partial<FindingAsked> = {}): FindingAsked {
  return { key: "Sign-in test", title: "Flaky", description: "It fails.", kind: "bug", ...changes };
}

describe("RoutineFindings", () => {
  it("opens a finding's Task in the run's Project, found while working on the run's Task", async () => {
    const runTaskId = await aRun();

    const found = await findings.open(runTaskId, aFinding());

    expect(found).toMatchObject({ how: "new", key: "sign-in test" });
    expect(findingTasks.opened.get(found.task.id)).toMatchObject({
      projectId: routine.projectId,
      title: "Flaky",
      kind: "bug",
      foundWhileWorkingOn: runTaskId,
    });
    await expect(findings.originOf(found.task.id)).resolves.toMatchObject({
      routine: { id: routine.id },
      runNumber: 1,
      foundAgainBy: [],
      cameBackFrom: undefined,
    });
  });

  it("opens none for a finding whose Task is open, by its key whatever the case and spacing", async () => {
    const first = await findings.open(await aRun(), aFinding());
    const again = await findings.open(await aRun(), aFinding({ key: "  sign-in   TEST " }));

    expect(again).toMatchObject({ how: "found-again", task: { id: first.task.id } });
    await expect(findings.originOf(first.task.id)).resolves.toMatchObject({ foundAgainBy: [2] });
  });

  it("opens none for a finding whose Task was Dropped", async () => {
    const first = await findings.open(await aRun(), aFinding());
    findingTasks.states.set(first.task.id, "dropped");

    await expect(findings.open(await aRun(), aFinding())).resolves.toMatchObject({
      how: "dropped-before",
      task: { id: first.task.id },
    });
  });

  it("opens a new Task for a finding that came back, linked to the one before", async () => {
    const first = await findings.open(await aRun(), aFinding());
    findingTasks.states.set(first.task.id, "done");

    const back = await findings.open(await aRun(), aFinding());

    expect(back.how).toBe("came-back");
    expect(back.task.id).not.toBe(first.task.id);
    await expect(findings.originOf(back.task.id)).resolves.toMatchObject({
      runNumber: 2,
      cameBackFrom: { id: first.task.id },
    });
  });

  it("opens one Task for the same finding opened twice at once in a run", async () => {
    const runTaskId = await aRun();

    const [one, other] = await Promise.all([
      findings.open(runTaskId, aFinding()),
      findings.open(runTaskId, aFinding()),
    ]);

    expect(one.task.id).toBe(other.task.id);
    expect((await runs.listOf(routine.id))[0]?.findings).toHaveLength(1);
  });

  it("opens again a finding cut short before its Task was made, which counts for nothing", async () => {
    const runTaskId = await aRun();
    findingTasks.cutOff = true;
    await expect(findings.open(runTaskId, aFinding())).rejects.toThrow("Cut off.");
    expect((await runs.listOf(routine.id))[0]?.findings).toEqual([]);

    await expect(findings.open(runTaskId, aFinding())).resolves.toMatchObject({ how: "new" });
    expect((await runs.listOf(routine.id))[0]?.findings).toHaveLength(1);
  });

  it("refuses to open more than a run may, and still notes one found again", async () => {
    const first = await findings.open(await aRun(), aFinding());
    const runTaskId = await aRun();
    for (let count = 0; count < MOST_OPENED_BY_A_RUN; count += 1) {
      await findings.open(runTaskId, aFinding({ key: `finding ${count}` }));
    }

    await expect(findings.open(runTaskId, aFinding({ key: "one more" }))).rejects.toThrow(
      "the most one run may",
    );
    await expect(findings.open(runTaskId, aFinding())).resolves.toMatchObject({
      how: "found-again",
      task: { id: first.task.id },
    });
  });

  it("refuses a Task that is no Routine's run", async () => {
    await expect(findings.open(randomUUID(), aFinding())).rejects.toThrow("no Routine's run");
    await expect(findings.originOf(randomUUID())).resolves.toBeUndefined();
  });
});

describe("What a run knows of the last one", () => {
  it("gives the first run no last run and no commit to look from", async () => {
    await expect(app.get(RoutineBriefs).forTask(await aRun())).resolves.toMatchObject({
      run: { run: { number: 1 } },
      lastFinished: undefined,
      findings: [],
    });
    await expect(runs.listForPage(routine.id)).resolves.toMatchObject({
      nextLooksFrom: undefined,
    });
  });

  it("gives the last run that ended Done, past a Dropped one, and each finding once", async () => {
    const looked = await aRun();
    projects.startedFromCommits.set(looked, "abc123");
    tasks.handoverNotes.set(looked, "All but the docs.");
    await findings.open(looked, aFinding());
    const dropped = await aRun();
    projects.startedFromCommits.set(dropped, "def456");
    await findings.open(dropped, aFinding());
    tasks.ended.add(dropped);
    tasks.statuses.set(dropped, { state: "dropped" });
    const { task } = await runs.runNow(routine.id, BY_ANN);

    const brief = await app.get(RoutineBriefs).forTask(task?.taskId ?? "");

    expect(brief?.lastFinished).toMatchObject({
      read: { run: { number: 1 } },
      commit: { id: "abc123", inHistory: true },
      handoverNote: "All but the docs.",
    });
    expect(brief?.findings).toHaveLength(1);
    await expect(runs.listForPage(routine.id)).resolves.toMatchObject({
      nextLooksFrom: "abc123",
    });
  });

  it("gives the page of each commit a run merged", async () => {
    const merged = await aRun();
    tasks.statuses.set(merged, {
      state: "published",
      published: { kind: "merged", commit: "4f1c2ab" },
    });

    const { commitUrls } = await runs.listForPage(routine.id);

    expect([...commitUrls]).toEqual([["4f1c2ab", "https://git.example.com/commit/4f1c2ab"]]);
  });

  it("says when the commit is gone from the base's history", async () => {
    projects.startedFromCommits.set(await aRun(), "gone99");
    projects.goneCommits.add("gone99");

    const brief = await app.get(RoutineBriefs).forTask(await aRun());

    expect(brief?.lastFinished?.commit).toEqual({ id: "gone99", inHistory: false });
  });
});
