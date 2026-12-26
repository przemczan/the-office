import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Routine } from "@the-office/contracts";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { ScheduleModule } from "../../../../platform/schedule/schedule.module.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { SessionPeople } from "../../../projects/index.js";
import { RoutineLocks } from "../../application/routine-locks.js";
import { RoutineFindings } from "../../application/routine-findings.js";
import { RoutineRunReader } from "../../application/routine-run-reader.js";
import { RoutineRuns } from "../../application/routine-runs.js";
import { Routines } from "../../application/routines.js";
import { RoutinePipelines } from "../../ports/routine-pipelines.js";
import { RoutineProjects } from "../../ports/routine-projects.js";
import { RoutineRepository } from "../../ports/routine-repository.js";
import { RoutineRunRepository } from "../../ports/routine-run-repository.js";
import { RoutineFindingRepository } from "../../ports/routine-finding-repository.js";
import { RoutineFindingTasks } from "../../ports/routine-finding-tasks.js";
import { PostgresRoutineFindingRepository } from "../postgres/postgres-routine-finding-repository.js";
import { RoutineRunTasks } from "../../ports/routine-run-tasks.js";
import {
  RoutinePipelinesStandIn,
  RoutineProjectsStandIn,
  RoutineFindingTasksStandIn,
  RoutineRunTasksStandIn,
} from "../../routines.fixtures.js";
import { RoutineOfficeActionsController } from "../http/routine-office-actions.controller.js";
import { RoutinesController } from "../http/routines.controller.js";
import { RoutineOfficeTools } from "../office-tools/routine-office-tools.js";
import { PostgresRoutineRepository } from "../postgres/postgres-routine-repository.js";
import { PostgresRoutineRunRepository } from "../postgres/postgres-routine-run-repository.js";
import { RoutineOfficeActions } from "./routine-office-actions.js";

const USER = { userId: "user-ann", name: "Ann Lee" };
const READY = { title: "Updates", plan: "Update them.", definitionOfDone: ["Tests pass."] };

const projects = new RoutineProjectsStandIn();
const pipelines = new RoutinePipelinesStandIn();
const tasks = new RoutineRunTasksStandIn();
let app: INestApplication;
let url: string;
let projectId: string;

beforeAll(async () => {
  const sessionPeople = new SessionPeople();
  sessionPeople.provide({
    personInSession: (sessionId) =>
      Promise.resolve(sessionId === "session-cto" ? "cto" : undefined),
    cardInSession: () => Promise.resolve({ name: "Cleo", title: "CTO" }),
    taskInSession: () => Promise.resolve(undefined),
    threadInSession: () => Promise.resolve(undefined),
    askedByInSession: () => Promise.resolve(USER),
  });
  ({ app, url } = await startTestApplication({
    database: true,
    imports: [ScheduleModule],
    controllers: [RoutinesController, RoutineOfficeActionsController],
    providers: [
      { provide: RoutineRepository, useClass: PostgresRoutineRepository },
      { provide: RoutineProjects, useValue: projects },
      { provide: RoutinePipelines, useValue: pipelines },
      { provide: OfficeToolRegistry, useValue: new OfficeToolRegistry() },
      { provide: SessionPeople, useValue: sessionPeople },
      EventBus,
      { provide: RoutineRunRepository, useClass: PostgresRoutineRunRepository },
      { provide: RoutineRunTasks, useValue: tasks },
      { provide: RoutineFindingRepository, useClass: PostgresRoutineFindingRepository },
      { provide: RoutineFindingTasks, useValue: new RoutineFindingTasksStandIn() },
      RoutineLocks,
      RoutineFindings,
      RoutineRunReader,
      RoutineRuns,
      Routines,
      RoutineOfficeActions,
      RoutineOfficeTools,
    ],
  }));
  pipelines.put("chore-default", { name: "Chore" });
});

afterAll(() => app.close());

/** Added as a row too, which a Project setting change needs. */
beforeEach(async () => {
  projectId = `project-${randomUUID()}`;
  await app.get<Database>(DATABASE).execute(sql`
    insert into projects (id, name, path, base_branch, mark_label, mark_colour, install_command,
      publishing_mode, default_pipeline, use_project_skills, added_at)
    values (${projectId}, 'App', ${`/repositories/${projectId}`}, 'main', 'A', 'teal', 'npm ci', 'merge', 'full', true, now())`);
  projects.projects.set(projectId, { id: projectId, name: "App", commandKeys: ["test"] });
});

function send(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

async function added(fields: object = READY): Promise<Routine> {
  const response = await send("POST", `/projects/${projectId}/routines`, fields);
  expect(response.status).toBe(201);
  return (await response.json()) as Routine;
}

async function confirmed(): Promise<Routine> {
  const { id, confirmablePartsSavedAt } = await added();
  const response = await send("POST", `/routines/${id}/confirmation`, {
    confirmablePartsSavedAt,
    switchOn: true,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as Routine;
}

function tool(name: string): OfficeTool {
  const [found] = app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
  if (!found) throw new Error(`${name} is not registered.`);
  return found;
}

async function called(name: string, input: object) {
  const each = tool(name);
  return each.run(each.input.parse(input), anOfficeToolCall("session-cto"));
}

function check(name: string, input: object) {
  return tool(name).authority?.check?.(input, anOfficeToolCall("session-cto"));
}

function groups(name: string, input: object) {
  return tool(name).authority?.groupsOf?.(input);
}

function dueTimes(schedule: string): Promise<Response> {
  const query = new URLSearchParams({ schedule });
  return send("GET", `/projects/${projectId}/routines/due-times?${query}`);
}

async function setBy(): Promise<unknown[]> {
  const { rows } = await app
    .get<Database>(DATABASE)
    .execute(
      sql`select * from project_setting_changes where project_id = ${projectId} order by at`,
    );
  return rows;
}

describe("Routines through their routes", () => {
  it("adds, lists, confirms, changes, switches and removes one", async () => {
    const routine = await confirmed();
    expect(routine).toMatchObject({
      on: true,
      confirmed: { by: { name: USER.name } },
      pipelineName: "Chore",
    });
    expect(routine.nextDue).toHaveLength(3);

    const changed = await send("PUT", `/routines/${routine.id}`, { priority: "low" });
    expect(await changed.json()).toMatchObject({ priority: "low", on: true });
    const off = await send("PUT", `/routines/${routine.id}/on`, { on: false });
    expect(await off.json()).toMatchObject({ on: false, nextDue: [] });

    const listed = await (await send("GET", `/projects/${projectId}/routines`)).json();
    expect(listed).toMatchObject({
      routines: [{ id: routine.id }],
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    expect((await send("DELETE", `/routines/${routine.id}`)).status).toBe(204);
    expect((await send("PUT", `/routines/${routine.id}/on`, { on: true })).status).toBe(404);
  });

  it("refuses switching on what isn't confirmed, 422 with every reason", async () => {
    const { id } = await added({ title: "Bare" });

    const refused = await send("PUT", `/routines/${id}/on`, { on: true });

    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      reasons: [
        "It has no Plan: write one first.",
        "It has no Definition of Done: write one first.",
      ],
    });
  });

  it("answers one by its id, and 404 once it is removed", async () => {
    const { id } = await added();
    const read = await send("GET", `/routines/${id}`);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ id, projectId });

    await send("DELETE", `/routines/${id}`);
    expect((await send("GET", `/routines/${id}`)).status).toBe(404);
  });

  it("answers the next due times of a schedule being chosen, and refuses one that is none", async () => {
    const chosen = await dueTimes(
      JSON.stringify({ kind: "day-of-the-month", day: "last", everyMonths: 1, time: "06:00" }),
    );

    expect(((await chosen.json()) as { dueTimes: string[] }).dueTimes).toHaveLength(3);
    expect((await dueTimes("monthly")).status).toBe(400);
  });

  it("runs one now for the user, lists the run, and refuses another while its Task is open", async () => {
    const { id } = await confirmed();

    const started = await send("POST", `/routines/${id}/runs`);

    expect(started.status).toBe(201);
    const run = await started.json();
    expect(run).toMatchObject({
      number: 1,
      ranBy: { name: USER.name },
      task: { title: "Updates" },
      result: { kind: "running" },
    });
    expect(await (await send("GET", `/routines/${id}/runs`)).json()).toEqual({
      runs: [run],
      nextLooksFrom: null,
      commitUrls: {},
    });
    expect(await (await send("GET", `/routines/${id}`)).json()).toMatchObject({
      lastRun: { number: 1 },
      openRun: { number: 1 },
    });
    const refused = await send("POST", `/routines/${id}/runs`);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      reasons: ['Its last Task, "Updates", is still open.'],
    });
  });

  it("answers 404 for the runs of one that was removed", async () => {
    expect((await send("GET", `/routines/${randomUUID()}/runs`)).status).toBe(404);
  });

  it("answers the engines a Pipeline's Stages run on", async () => {
    const answer = await send(
      "GET",
      `/projects/${projectId}/routines/engines?pipelineId=chore-default`,
    );

    expect(await answer.json()).toMatchObject({ engines: [{ name: "Claude Max" }] });
  });
});

describe("Routines through their Office tools", () => {
  it("leaves one an Agent changed Not confirmed and Off, recording the person", async () => {
    const routine = await confirmed();

    const result = await called("change_routine", { routineId: routine.id, priority: "low" });

    expect(result).toMatchObject({ isError: false });
    expect(result.text).toContain("Not confirmed");
    const read = await called("read_routine", { routineId: routine.id });
    expect(read.text).toContain("- State: Off");
    expect(read.text).toContain("- Priority: low");
    expect(JSON.stringify((await setBy()).at(-1))).toContain("Cleo");
  });

  it("adds one, lists it and removes it", async () => {
    expect((await called("create_routine", { ...READY, projectId })).text).toContain(
      "Off and Not confirmed",
    );
    const list = await called("list_routines", { projectId });
    expect(list.text).toContain("Updates (id ");
    expect(list.text).toContain("Every Monday, 06:00");
    const routineId = /\(id ([0-9a-f-]{36})\)/.exec(list.text)?.[1];
    expect((await called("remove_routine", { routineId })).isError).toBe(false);
    expect((await called("list_routines", { projectId })).text).toBe("The Project has no Routine.");
  });

  it("runs one now for a person, whom the run names", async () => {
    const { id } = await confirmed();

    expect((await called("run_routine_now", { routineId: id })).text).toContain("Run 1: Running");

    expect(await check("run_routine_now", { routineId: id })).toContain("is still open");
    const read = await called("read_routine", { routineId: id });
    expect(read.text).toContain("by Cleo: Running");
  });

  it("refuses a call before anyone is asked to approve it", async () => {
    const { id } = await added();

    expect(await check("switch_routine", { routineId: id, on: true })).toContain(
      "aren't confirmed",
    );
    expect(await check("switch_routine", { routineId: id, on: false })).toBeUndefined();
    expect(await check("create_routine", { projectId, title: "updates" })).toContain("already");
    expect(await check("remove_routine", { routineId: randomUUID() })).toContain("no Routine");
  });

  it("is ruled by Publishing settings too when it makes a Routine publish on its own", async () => {
    const { id } = await added();
    const publishing = "on-its-own";

    expect(await groups("create_routine", { projectId, title: "Other", publishing })).toEqual([
      "publishingSettings",
    ]);
    expect(await groups("change_routine", { routineId: id, publishing })).toEqual([
      "publishingSettings",
    ]);
    await send("PUT", `/routines/${id}`, { publishing });
    expect(await groups("change_routine", { routineId: id, publishing })).toEqual([]);
  });

  it("drafts a change in words, applies it as the Proposal's, and then reads stale", async () => {
    const { id } = await confirmed();
    const change = tool("change_routine");
    const input = change.input.parse({
      routineId: id,
      schedule: { kind: "days-of-the-week", weekdays: [5], everyWeeks: 2, time: "07:30" },
    });

    const draft = await change.draft?.(input);
    expect(draft?.subject).toMatchObject({ kind: "routine", id, title: "Updates" });
    expect(draft?.fields).toEqual([
      {
        label: "Schedule",
        before: "Every Monday, 06:00",
        after: "Every 2 weeks on Friday, 07:30",
        form: "short",
      },
    ]);

    const proposalId = randomUUID();
    const applied = await change.applyFor?.(input, { user: USER, proposedBy: "cto", proposalId });
    expect(applied?.text).toContain("Not confirmed");
    expect(JSON.stringify((await setBy()).at(-1))).toContain(proposalId);
    expect((await change.draft?.(input))?.fingerprint).not.toEqual(draft?.fingerprint);
  });
});
