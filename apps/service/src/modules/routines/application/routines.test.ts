import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../platform/database/database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import type { SettingChangedBy } from "../../projects/index.js";
import { PostgresRoutineRepository } from "../adapters/postgres/postgres-routine-repository.js";
import { RoutineChanged } from "../domain/routine-events.js";
import { RoutineNotFound } from "../domain/routine-not-found.js";
import { RoutineRefused } from "../domain/routine-refused.js";
import { RoutinePipelines } from "../ports/routine-pipelines.js";
import { RoutineProjects } from "../ports/routine-projects.js";
import { RoutineRepository } from "../ports/routine-repository.js";
import {
  RoutinePipelinesStandIn,
  RoutineFindingTasksStandIn,
  RoutineRunTasksStandIn,
  RoutineProjectsStandIn,
  UNCAPPED_ENGINE,
} from "../routines.fixtures.js";
import { RoutineLocks } from "./routine-locks.js";
import { RoutineRunReader } from "./routine-run-reader.js";
import { RoutineRunRepository } from "../ports/routine-run-repository.js";
import { RoutineFindingRepository } from "../ports/routine-finding-repository.js";
import { RoutineFindingTasks } from "../ports/routine-finding-tasks.js";
import { PostgresRoutineFindingRepository } from "../adapters/postgres/postgres-routine-finding-repository.js";
import { RoutineRunTasks } from "../ports/routine-run-tasks.js";
import { PostgresRoutineRunRepository } from "../adapters/postgres/postgres-routine-run-repository.js";
import { Routines, type RoutineChangeAsker } from "./routines.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const BY_ANN: SettingChangedBy = { kind: "user", user: ANN };
const THE_USER: RoutineChangeAsker = { by: BY_ANN, byAgent: false };
const AN_AGENT: RoutineChangeAsker = { by: BY_ANN, byAgent: true };
const READY = { title: "Updates", plan: "Update them.", definitionOfDone: ["Tests pass."] };

const projects = new RoutineProjectsStandIn();
let pipelines: RoutinePipelinesStandIn;
let app: INestApplication;
let routines: Routines;
let projectId: string;

beforeAll(async () => {
  pipelines = new RoutinePipelinesStandIn();
  ({ app } = await startTestApplication({
    database: true,
    imports: [ScheduleModule],
    providers: [
      { provide: RoutineRepository, useClass: PostgresRoutineRepository },
      { provide: RoutineProjects, useValue: projects },
      { provide: RoutinePipelines, useValue: pipelines },
      EventBus,
      { provide: RoutineRunRepository, useClass: PostgresRoutineRunRepository },
      { provide: RoutineRunTasks, useValue: new RoutineRunTasksStandIn() },
      { provide: RoutineFindingRepository, useClass: PostgresRoutineFindingRepository },
      { provide: RoutineFindingTasks, useValue: new RoutineFindingTasksStandIn() },
      RoutineLocks,
      RoutineRunReader,
      Routines,
    ],
  }));
  routines = app.get(Routines);
});

afterAll(() => app.close());

beforeEach(async () => {
  projectId = await aProject();
  pipelines.put("chore-default", { name: "Chore" });
});

/** Added as a row too, which a Project setting change needs. */
async function aProject(): Promise<string> {
  const id = `project-${randomUUID()}`;
  await app.get<Database>(DATABASE).execute(sql`
    insert into projects (id, name, path, base_branch, mark_label, mark_colour, install_command,
      publishing_mode, default_pipeline, use_project_skills, added_at)
    values (${id}, 'App', ${`/repositories/${id}`}, 'main', 'A', 'teal', 'npm ci', 'merge', 'full', true, now())`);
  projects.projects.set(id, { id, name: "App", commandKeys: ["test"] });
  return id;
}

async function confirmed() {
  const { routine } = await routines.add(projectId, READY, THE_USER);
  return routines.confirm(routine.id, ANN, routine.confirmablePartsSavedAt, { switchOn: true });
}

async function summaries(): Promise<string[]> {
  const { rows } = await app
    .get<Database>(DATABASE)
    .execute<{ summary: string }>(
      sql`select summary from project_setting_changes where project_id = ${projectId} order by at`,
    );
  return rows.map(({ summary }) => summary);
}

describe("Routines", () => {
  it("adds one Off and Not confirmed, on its Project's Pipeline for its Kind", async () => {
    const changes: RoutineChanged[] = [];
    const stop = app.get(EventBus).subscribe(RoutineChanged, (event) => void changes.push(event));

    const added = await routines.add(projectId, { title: "Updates" }, THE_USER);
    stop();

    expect(added.routine).toMatchObject({ pipelineId: "chore-default", confirmation: undefined });
    expect(added).toMatchObject({ pipelineName: "Chore", nextDue: [], cannotRun: [] });
    expect(added.switchOnProblems.map(({ settledIn }) => settledIn)).toEqual([
      "routine",
      "routine",
    ]);
    expect(await routines.read(added.routine.id)).toEqual(added);
    expect(changes).toMatchObject([{ projectId, routineId: added.routine.id }]);
  });

  it("refuses a title its Project has, whatever the case, and lets another Project have it", async () => {
    await routines.add(projectId, READY, THE_USER);
    const other = await aProject();

    await expect(
      routines.add(projectId, { ...READY, title: "updates" }, THE_USER),
    ).rejects.toBeInstanceOf(RoutineRefused);
    await expect(routines.add(other, READY, THE_USER)).resolves.toBeDefined();
  });

  it("refuses a Pipeline the Project can't choose", async () => {
    await expect(
      routines.add(projectId, { ...READY, pipelineId: "gone" }, THE_USER),
    ).rejects.toThrow('"gone"');
  });

  it("confirms and switches on at once, shows the next three due times, and records each change", async () => {
    const on = await confirmed();
    expect(on.nextDue).toHaveLength(3);
    expect(on.switchOnProblems).toEqual([]);

    await routines.switch(on.routine.id, false, THE_USER);
    await routines.switch(on.routine.id, false, THE_USER);
    await routines.remove(on.routine.id, THE_USER);

    await expect(routines.read(on.routine.id)).rejects.toBeInstanceOf(RoutineNotFound);
    expect(await summaries()).toEqual([
      "added the Routine Updates",
      "confirmed the Routine Updates and switched it On",
      "switched the Routine Updates Off",
      "removed the Routine Updates",
    ]);
  });

  it("keeps a user's unrelated save confirmed, and an Agent's Not confirmed and Off", async () => {
    const { routine } = await confirmed();

    const byUser = await routines.change(routine.id, { priority: "low" }, THE_USER);
    const byAgent = await routines.change(routine.id, { priority: "high" }, AN_AGENT);

    expect(byUser.routine).toMatchObject({ onSince: routine.onSince, priority: "low" });
    expect(byAgent.routine).toMatchObject({ onSince: undefined, confirmation: undefined });
  });

  it("keeps nothing of a confirmation whose switch on is refused, naming every reason", async () => {
    pipelines.put("chore-default", { commandKeys: ["deploy"], engines: [UNCAPPED_ENGINE] });
    const { routine } = await routines.add(projectId, READY, THE_USER);

    const refused = routines.confirm(routine.id, ANN, routine.confirmablePartsSavedAt, {
      switchOn: true,
    });

    await expect(refused).rejects.toMatchObject({
      reasons: [
        "Its Pipeline chore-default runs deploy, which App has no command for.",
        "Claude API has no usage windows and no Daily cap, so nothing would cap this Routine.",
      ],
    });
    expect((await routines.read(routine.id)).routine.confirmation).toBeUndefined();
  });

  it("can't run while a Role its Pipeline names is vacant, which doesn't keep it Off", async () => {
    pipelines.put("chore-default", { vacantRoles: ["reviewer"], unheldDuties: ["Reviews"] });
    const { routine, switchOnProblems } = await confirmed();

    expect(switchOnProblems).toEqual([]);
    expect(routine.onSince).toBeDefined();
    expect((await routines.read(routine.id)).cannotRun.map(({ settledIn }) => settledIn)).toEqual([
      "people",
      "people",
    ]);
  });

  it("finds the Routines that name a Pipeline, On or Off", async () => {
    const pipelineId = `pipeline-${randomUUID()}`;
    pipelines.put(pipelineId);
    await routines.add(projectId, { ...READY, pipelineId }, THE_USER);

    const naming = await routines.namingPipeline(pipelineId);

    expect(naming.map(({ title }) => title)).toEqual(["Updates"]);
  });
});
