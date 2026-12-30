import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  archivedTasksPageSchema,
  autoModeSettingSchema,
  fireAlarmSchema,
  historySchema,
  queueSchema,
  readinessSchema,
  taskReadinessListSchema,
  ideaSchema,
  initiativeSchema,
  startAnswerSchema,
  taskMoveCheckSchema,
  taskListSchema,
  taskSchema,
  workRefusalSchema,
  type ArchivedTasksPage,
  type PlanChange,
  type QueuedTask,
  type Task,
} from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EngineModels, FIRST_CLAUDE_CODE_ENGINE, type Engine } from "../../../engine/index.js";
import { EngineSettingsForTests } from "../../../engine/index.fixtures.js";
import { projectPipelinesForTests } from "../../../pipelines/index.fixtures.js";
import { AutoModes } from "../../application/auto-modes.js";
import { PlanningService } from "../../application/planning-service.js";
import { TaskStageEdits } from "../../application/task-stage-edits.js";
import { TaskService } from "../../application/task-service.js";
import type { Author } from "../../domain/author.js";
import { AlarmSounded, AllClearGiven } from "../../domain/fire-alarm-events.js";
import { makeAPlanOpening } from "../../domain/planning.js";
import { defaultWorkPrompts } from "../../domain/work-prompt-templates.fixtures.js";
import { TaskPaused } from "../../domain/task-events.js";
import { TaskRefused } from "../../domain/task-refused.js";
import { FireAlarmRepository } from "../../ports/fire-alarm-repository.js";
import { QueueRepository } from "../../ports/queue-repository.js";
import { TaskRepository } from "../../ports/task-repository.js";
import { KnownPipelines } from "../../ports/known-pipelines.js";
import { KnownProjects } from "../../ports/known-projects.js";
import { ProjectGitStateOperations } from "../../ports/project-git-state-operations.js";
import { aNamedGitStateOperation } from "../../domain/git-state-operation-words.fixtures.js";
import { QueueService } from "../../application/queue-service.js";
import {
  ANOTHER_SIGNED_IN_FOR_TESTS,
  signedInAs,
} from "../../../../platform/http/signed-in-requests.fixtures.js";
import { Schedule } from "../../../../platform/schedule/schedule.js";
import { SystemHealthRecorder } from "../../../../platform/system-health/system-health-recorder.js";
import { queriesOfRequest } from "../../../../platform/system-health/system-health.fixtures.js";
import type { ManualSchedule } from "../../../../platform/schedule/schedule.fixtures.js";
import {
  FireAlarmRepositoryForTests,
  KnownEngineCascadeForTests,
  KnownProjectsForTests,
  ProjectGitStateOperationsForTests,
  ProjectInitiativeBranchesForTests,
  ProjectWorktreesForTests,
  TaskDecisionsForTests,
  TaskThreadsForTests,
  TaskTokensForTests,
  UNKNOWN_PROJECT,
  WorkSettingsForTests,
} from "../../ports/work-ports.fixtures.js";
import { ANN_LEE, BEN_ITO } from "../../domain/work.fixtures.js";
import { WorkSettings } from "../../ports/work-settings.js";
import {
  sendJson,
  startWorkApplication,
  webEventsOf,
  type WorkApplication,
} from "../../work-application.fixtures.js";
import { initiativesHttp } from "../../initiatives.controller.fixtures.js";
import { TaskTimelineTimes } from "../../application/task-timeline-times.js";
import { ownProjectsQueue } from "../postgres/postgres-queue-repository.fixtures.js";
import {
  blockedBy,
  HOUR,
  MANY_REQUESTS_TEST_MS,
  MY_PLAN,
  nothing,
  tasksHttp,
} from "../../tasks.controller.fixtures.js";

let officeData: string;
let work: WorkApplication;
/** Whoever holds Plans in these tests. */
const THE_PLANNER: Author = { kind: "person", roleKey: "planner" };

/** The test's own Project: every test file shares the database. */
let projectId: string;

const {
  create,
  addDependency,
  plan,
  toPlanning,
  proposedTask,
  readTask,
  move,
  moveProblems,
  saveAndConfirmParts,
  otherProject,
  readyTask,
  startCheck,
  reasonsOf,
  requestStart,
  finish,
  ownProjectTasks,
  sound,
  storedTask,
  estimatedTask,
  windowRead,
  newReading,
  dailyCaps,
  usedToday,
} = tasksHttp(() => ({ work, projectId }));
const { shape, addTask, post: postToInitiative, capture } = initiativesHttp(() => work);

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-tasks-http-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  // Its own Office-wide limit, so lowering it refuses no other file's Start.
  projectId = `project-${randomUUID()}`;
  work = await startWorkApplication(officeData, [
    { provide: WorkSettings, useValue: new WorkSettingsForTests() },
    ownProjectsQueue(() => [projectId]),
    ownProjectTasks(),
  ]);
});

afterEach(async () => {
  await work.app.close();
});

describe("POST /api/tasks", () => {
  it("creates an unplanned Task in Backlog with no Pipeline yet", async () => {
    const task = await create({ title: " Fix the login redirect ", priority: "high" });

    expect(task).toMatchObject({
      title: "Fix the login redirect",
      projectId,
      state: "backlog",
      priority: "high",
      tags: [],
      plan: "",
      planConfirmed: false,
      definitionOfDone: [],
      definitionOfDoneConfirmed: false,
      pipelineId: null,
      proposedPipeline: null,
      originIdeaId: null,
      createdBy: ANN_LEE,
    });
    expect(webEventsOf(work)).toEqual([{ type: "task.created", taskId: task.id }]);
  });

  it("refuses a Task without a title or Project, saving nothing", async () => {
    const response = await sendJson(work, "POST", "/tasks", {
      title: "",
      projectId: UNKNOWN_PROJECT,
      priority: "normal",
    });

    expect(response.status).toBe(422);
    expect(workRefusalSchema.parse(await response.json()).reasons).toEqual([
      "Give the Task a title.",
      `There is no Project "${UNKNOWN_PROJECT}".`,
    ]);
    expect(work.published).toEqual([]);
  });
});

describe("GET /api/tasks", () => {
  it("reads one, and answers 404 for one that isn't there", async () => {
    const task = await create();

    const read = await sendJson(work, "GET", `/tasks/${task.id}`);

    expect(taskSchema.parse(await read.json())).toEqual(task);
    expect((await sendJson(work, "GET", `/tasks/${randomUUID()}`)).status).toBe(404);
  });

  it("lists the board's Tasks without their long texts, and the archived ones apart", async () => {
    const onTheBoard = await create({ description: "A long story." });
    const archived = await create();
    await sendJson(work, "POST", `/tasks/${archived.id}/drop`);
    await sendJson(work, "POST", `/tasks/${archived.id}/archive`);

    const board = (await (await sendJson(work, "GET", "/tasks")).json()) as Record<
      string,
      unknown
    >[];
    const archive = taskListSchema.parse(
      await (await sendJson(work, "GET", "/tasks?archived=true")).json(),
    );

    const listed = board.find(({ id }) => id === onTheBoard.id);
    expect(() => taskListSchema.parse(board)).not.toThrow();
    expect(listed).toMatchObject({ title: onTheBoard.title, state: "backlog" });
    expect(listed).not.toHaveProperty("description");
    expect(listed).not.toHaveProperty("plan");
    expect(listed).not.toHaveProperty("definitionOfDone");
    expect(board.map(({ id }) => id)).not.toContain(archived.id);
    expect(archive.map(({ id }) => id)).toContain(archived.id);
    expect(archive.map(({ id }) => id)).not.toContain(onTheBoard.id);
  });
});

async function archivedPage(query: string): Promise<ArchivedTasksPage> {
  const response = await sendJson(work, "GET", `/tasks/archived?${query}`);
  expect(response.status).toBe(200);
  return archivedTasksPageSchema.parse(await response.json());
}

async function archiveDropped(title: string): Promise<Task> {
  const task = await create({ title });
  await sendJson(work, "POST", `/tasks/${task.id}/drop`);
  await sendJson(work, "POST", `/tasks/${task.id}/archive`);
  return task;
}

function queriesOf(path: string): Promise<number> {
  return queriesOfRequest(work.app.get(SystemHealthRecorder), "GET", `/api${path}`, async () => {
    expect((await fetch(`${work.url}/api${path}`)).status).toBe(200);
  });
}

async function initiativesWithATask(count: number): Promise<void> {
  for (let made = 0; made < count; made += 1) {
    await addTask(await shape(await capture()), projectId);
  }
}

describe("reads that must not grow with what they list", () => {
  it(
    "GET /api/tasks makes the same number of queries with 3 and with 30 Initiatives",
    async () => {
      await initiativesWithATask(3);
      const withThree = await queriesOf("/tasks");
      await initiativesWithATask(27);

      expect(await queriesOf("/tasks")).toBe(withThree);
      expect(withThree).toBeGreaterThan(0);
    },
    MANY_REQUESTS_TEST_MS,
  );

  it("GET /api/tasks/readiness makes the same number of queries with 1 and with 12 Tasks", async () => {
    await create();
    const withOne = await queriesOf("/tasks/readiness");
    for (let made = 0; made < 11; made += 1) await create();

    expect(await queriesOf("/tasks/readiness")).toBe(withOne);
    expect(withOne).toBeGreaterThan(0);
  });
});

describe("GET /api/tasks/readiness", () => {
  it("answers each Task in Planning or Backlog on the board as its own checklist does", async () => {
    const backlog = await create();
    const planning = await proposedTask();
    const ready = await readyTask();
    const dropped = await create();
    await sendJson(work, "POST", `/tasks/${dropped.id}/drop`);
    work.app.get(TaskDecisionsForTests).open.set(planning.id, 2);

    const response = await fetch(`${work.url}/api/tasks/readiness`);

    const list = taskReadinessListSchema.parse(await response.json());
    for (const { id } of [backlog, planning]) {
      const own = readinessSchema.parse(
        await (await fetch(`${work.url}/api/tasks/${id}/readiness`)).json(),
      );
      expect(list.find(({ taskId }) => taskId === id)).toEqual({ taskId: id, ...own });
    }
    expect(
      list
        .find(({ taskId }) => taskId === planning.id)
        ?.lines.find(({ part }) => part === "decisions")?.problems,
    ).toEqual(["Answer the 2 open Decisions before the Task can be Ready."]);
    const listed = list.map(({ taskId }) => taskId);
    expect(listed).not.toContain(ready.id);
    expect(listed).not.toContain(dropped.id);
  });
});

describe("GET /api/tasks/archived", () => {
  it("answers only archived Tasks matching the search, the one that ended last on top", async () => {
    const word = `archive${randomUUID().replaceAll("-", "")}`;
    const first = await archiveDropped(`First ${word}`);
    const second = await archiveDropped(`Second ${word}`);
    await create({ title: `On the board ${word}` });
    await archiveDropped("Another, not matching");

    const page = await archivedPage(`query=${word}`);

    expect(page.tasks.map(({ id }) => id)).toEqual([second.id, first.id]);
    expect(page).toMatchObject({
      page: 1,
      pageSize: 25,
      total: 2,
      counts: { done: 0, dropped: 2 },
    });
  });

  it("gives 25 to a page, filters by state with counts of each, and narrows by Project", async () => {
    const word = `archive${randomUUID().replaceAll("-", "")}`;
    for (let index = 0; index < 26; index += 1) await archiveDropped(`Task ${index} ${word}`);

    const firstPage = await archivedPage(`query=${word}`);
    const secondPage = await archivedPage(`query=${word}&page=2`);
    const doneOnly = await archivedPage(`query=${word}&state=done`);
    const inProject = await archivedPage(`query=${word}&project=${projectId}`);
    const inAnotherProject = await archivedPage(`query=${word}&project=${randomUUID()}`);

    expect(firstPage.tasks).toHaveLength(25);
    expect(firstPage).toMatchObject({ total: 26, counts: { done: 0, dropped: 26 } });
    expect(secondPage.tasks).toHaveLength(1);
    expect(doneOnly).toMatchObject({ total: 0, counts: { done: 0, dropped: 26 } });
    expect(inProject.total).toBe(26);
    expect(inAnotherProject).toMatchObject({ total: 0, counts: { done: 0, dropped: 0 } });
  });

  it("refuses a page that isn't a whole number from 1", async () => {
    expect((await sendJson(work, "GET", "/tasks/archived?page=0")).status).toBe(400);
  });
});

describe("POST /api/tasks/:id/drop", () => {
  it("drops a Task, which then stays dropped", async () => {
    const task = await create();
    work.published.length = 0;

    const dropped = taskSchema.parse(
      await (await sendJson(work, "POST", `/tasks/${task.id}/drop`)).json(),
    );
    const again = await sendJson(work, "POST", `/tasks/${task.id}/drop`);

    expect(dropped.state).toBe("dropped");
    expect(again.status).toBe(200);
    expect(webEventsOf(work)).toEqual([
      { type: "task.state-changed", taskId: task.id, from: "backlog", to: "dropped" },
    ]);
  });
});

describe("PUT /api/tasks/:id/commit-message", () => {
  it("answers the default until one is written, then the one written, trimmed, and announces it", async () => {
    const task = await create({
      description: "Land on the page I came from.\n\nWith its filters.",
    });
    expect(task).toMatchObject({
      commitMessage: `${task.title}\n\nLand on the page I came from.`,
      commitMessageWritten: false,
      commitMessagePublishedAt: null,
    });
    work.published.length = 0;

    const response = await sendJson(work, "PUT", `/tasks/${task.id}/commit-message`, {
      message: "  fix(work): land on the page I came from\n\nKeeps its filters.\n",
    });

    expect(taskSchema.parse(await response.json())).toMatchObject({
      state: "backlog",
      commitMessage: "fix(work): land on the page I came from\n\nKeeps its filters.",
      commitMessageWritten: true,
    });
    expect(webEventsOf(work)).toEqual([{ type: "task.commit-message-changed", taskId: task.id }]);
    const cleared = await sendJson(work, "PUT", `/tasks/${task.id}/commit-message`, {
      message: " ",
    });
    expect(taskSchema.parse(await cleared.json())).toMatchObject({
      commitMessage: `${task.title}\n\nLand on the page I came from.`,
      commitMessageWritten: false,
    });
  });

  it("refuses once Publish landed it, which the Task then shows", async () => {
    const task = await create();
    await sendJson(work, "PUT", `/tasks/${task.id}/commit-message`, { message: "Land it" });
    await work.app.get(TaskService).markCommitMessagePublished(task.id);

    const response = await sendJson(work, "PUT", `/tasks/${task.id}/commit-message`, {
      message: "Something else",
    });

    expect(response.status).toBe(422);
    expect(workRefusalSchema.parse(await response.json()).reasons).toEqual([
      "Publish has landed the commit message, so it no longer changes.",
    ]);
    const read = await readTask(task.id);
    expect(read.commitMessage).toBe("Land it");
    expect(read.commitMessagePublishedAt).not.toBeNull();
  });
});

describe("POST and DELETE /api/tasks/:id/dependencies", () => {
  it("makes a Task wait for one in another Project, kept across a read, and announces it", async () => {
    const schema = await create({ title: "Queue schema" });
    projectId = `project-${randomUUID()}`;
    const client = await create({ title: "Mobile sync client" });
    work.published.length = 0;

    const response = await addDependency(client.id, schema.id);

    expect(response.status).toBe(200);
    expect(taskSchema.parse(await response.json()).blockedBy).toEqual([schema.id]);
    expect((await readTask(client.id)).blockedBy).toEqual([schema.id]);
    expect(webEventsOf(work)).toEqual([
      { type: "task.dependency-added", taskId: client.id, blockerId: schema.id },
    ]);
  });

  it("refuses one that would close a cycle, with the reason", async () => {
    const schema = await create({ title: "Queue schema" });
    const flash = await create({ title: "Store the queue on flash" });
    await addDependency(flash.id, schema.id);

    const refused = await addDependency(schema.id, flash.id);

    expect(refused.status).toBe(422);
    expect(workRefusalSchema.parse(await refused.json()).reasons).toEqual([
      `"Store the queue on flash" already waits for "Queue schema", so "Queue schema" can't wait for it.`,
    ]);
    expect((await readTask(schema.id)).blockedBy).toEqual([]);
  });
});

describe("POST /api/tasks/:id/planning", () => {
  it("opens the Planner's planning Thread, leaving the Task in Backlog with no worktree made", async () => {
    const task = await create();
    work.published.length = 0;

    const response = await plan(task.id);
    const again = await plan(task.id);

    expect(response.status).toBe(200);
    expect(taskSchema.parse(await response.json()).state).toBe("backlog");
    expect(again.status).toBe(200);
    expect((await readTask(task.id)).state).toBe("backlog");
    expect(work.app.get(ProjectWorktreesForTests).opened).not.toContain(`${projectId}/${task.id}`);
    expect(
      work.app.get(TaskThreadsForTests).opened.filter(({ taskId }) => taskId === task.id),
    ).toEqual([{ taskId: task.id, roleKey: "planner", title: "Planning" }]);
    expect(webEventsOf(work)).toEqual([]);
  });

  it("moves the Task to Planning by the Planner's start_planning, its worktree made first", async () => {
    const task = await create();
    await plan(task.id);
    work.published.length = 0;

    const planning = await toPlanning(task.id);

    expect(planning.state).toBe("planning");
    expect(work.app.get(ProjectWorktreesForTests).opened).toContain(`${projectId}/${task.id}`);
    expect(webEventsOf(work)).toEqual([
      { type: "task.state-changed", taskId: task.id, from: "backlog", to: "planning" },
    ]);
    const changes = await work.app.get(TaskRepository).stateChangesOf(task.id);
    expect(changes.at(-1)).toMatchObject({ from: "backlog", to: "planning", by: THE_PLANNER });
  });

  it("has Make a plan start the Planner in the planning Thread Plan with… opened", async () => {
    const task = await create();
    await plan(task.id);
    const threads = work.app.get(TaskThreadsForTests);
    const threadId = await threads.personsThreadIdOn(task.id, "planner");

    const response = await sendJson(work, "POST", `/tasks/${task.id}/make-a-plan`, {
      autoMode: false,
    });

    expect(taskSchema.parse(await response.json()).state).toBe("planning");
    expect(threads.started.filter(({ taskId }) => taskId === task.id)).toEqual([]);
    expect(threads.askedAgain).toContainEqual({
      threadId,
      opening: makeAPlanOpening(defaultWorkPrompts(), false),
    });
  });
});

describe("POST /api/tasks/:id/back-to-backlog", () => {
  it("moves a Task in Planning back to Backlog, keeping its parts Not confirmed, recorded in History", async () => {
    const task = await proposedTask();
    await saveAndConfirmParts(task.id);
    await work.app.get(PlanningService).markPlanned(task.id);
    work.published.length = 0;

    const response = await sendJson(work, "POST", `/tasks/${task.id}/back-to-backlog`);

    expect(response.status).toBe(200);
    expect(taskSchema.parse(await response.json())).toMatchObject({
      state: "backlog",
      plan: MY_PLAN.plan,
      planConfirmed: false,
      definitionOfDone: ["Mine."],
      definitionOfDoneConfirmed: false,
      proposedPipeline: { pipelineId: "full" },
      markedPlanned: false,
    });
    expect(webEventsOf(work)).toContainEqual({
      type: "task.state-changed",
      taskId: task.id,
      from: "planning",
      to: "backlog",
    });
    const changes = await work.app.get(TaskRepository).stateChangesOf(task.id);
    expect(changes.at(-1)).toMatchObject({
      from: "planning",
      to: "backlog",
      by: { kind: "user" },
    });
    const history = historySchema.parse(
      await (await sendJson(work, "GET", `/tasks/${task.id}/history`)).json(),
    );
    expect(history).toContainEqual(
      expect.objectContaining({ kind: "state-change", from: "planning", to: "backlog" }),
    );
  });

  it("is refused in Backlog, naming why", async () => {
    const task = await create();

    const refused = await sendJson(work, "POST", `/tasks/${task.id}/back-to-backlog`);

    expect(refused.status).toBe(422);
    expect(workRefusalSchema.parse(await refused.json()).reasons).toEqual([
      "A Task in Backlog can't go back to Backlog: only one in Planning or Ready does.",
    ]);
  });
});

/** A Task planned with Make a plan, with what the Planner proposed onto it. */
async function proposedWithMakeAPlan(autoMode: boolean): Promise<Task> {
  const task = await create();
  await sendJson(work, "POST", `/tasks/${task.id}/make-a-plan`, { autoMode });
  await proposeParts(task.id);
  return task;
}

/** What the Planner proposes onto a Task in Planning: its Plan, Definition of Done and Pipeline. */
async function proposeParts(taskId: string): Promise<void> {
  const planning = work.app.get(PlanningService);
  await planning.writePlan(
    taskId,
    { plan: "Keep the requested path through the sign-in." },
    THE_PLANNER,
    {},
  );
  await planning.writeDefinitionOfDone(
    taskId,
    ["Signing in returns to the page asked for."],
    THE_PLANNER,
    {},
  );
  await planning.proposePipeline(
    taskId,
    { pipelineId: "full", reason: "It changes code." },
    THE_PLANNER,
  );
}

/** The whole queue, first place first. */
async function listedQueue(): Promise<QueuedTask[]> {
  return queueSchema.parse(await (await sendJson(work, "GET", "/queue")).json());
}

async function autoModeSetting(): Promise<boolean> {
  const response = await sendJson(work, "GET", "/settings/auto-mode");
  return autoModeSettingSchema.parse(await response.json()).autoMode;
}

describe("Auto mode", () => {
  it("is off until chosen, then Make a plan keeps the choice on the Task and as the default", async () => {
    const before = await autoModeSetting();
    const task = await create();

    const response = await sendJson(work, "POST", `/tasks/${task.id}/make-a-plan`, {
      autoMode: true,
    });

    expect(before).toBe(false);
    expect(taskSchema.parse(await response.json())).toMatchObject({
      state: "planning",
      autoMode: true,
    });
    expect(await autoModeSetting()).toBe(true);
    expect(work.app.get(TaskThreadsForTests).started).toEqual([
      {
        taskId: task.id,
        roleKey: "planner",
        title: "Planning",
        opening: makeAPlanOpening(defaultWorkPrompts(), true),
      },
    ]);
    const unanswered = await sendJson(work, "POST", `/tasks/${task.id}/make-a-plan`, {});
    expect(unanswered.status).toBe(400);
  });

  it("confirms every part and marks the Task Ready in one save once the Planner marks it planned", async () => {
    const task = await proposedWithMakeAPlan(true);
    work.published.length = 0;

    const marked = await work.app.get(PlanningService).markPlanned(task.id);

    expect(marked.outcome).toBe("ready");
    expect(await readTask(task.id)).toMatchObject({
      state: "in-progress",
      planConfirmed: true,
      definitionOfDoneConfirmed: true,
      pipelineId: "full",
      proposedPipeline: null,
    });
    expect(webEventsOf(work).slice(0, 5)).toEqual([
      { type: "task.marked-planned", taskId: task.id },
      { type: "task.plan-confirmed", taskId: task.id },
      { type: "task.definition-of-done-confirmed", taskId: task.id },
      { type: "task.pipeline-confirmed", taskId: task.id, pipelineId: "full" },
      { type: "task.state-changed", taskId: task.id, from: "planning", to: "ready" },
    ]);
    const changes = await work.app.get(TaskRepository).stateChangesOf(task.id);
    expect(changes.find(({ to }) => to === "ready")).toMatchObject({
      from: "planning",
      to: "ready",
      by: {
        kind: "auto-mode",
        confirmed: [
          { part: "plan" },
          { part: "definition-of-done" },
          { part: "pipeline", pipelineId: "full" },
        ],
      },
    });
    expect(changes.at(-1)).toMatchObject({
      from: "ready",
      to: "in-progress",
      by: { kind: "auto-mode", confirmed: [] },
    });
  });

  it("waits while a Decision on the Task is open, and marks it Ready once it is answered", async () => {
    const task = await proposedWithMakeAPlan(true);
    const decisions = work.app.get(TaskDecisionsForTests);
    decisions.open.set(task.id, 1);
    const planning = work.app.get(PlanningService);

    const waiting = await planning.markPlanned(task.id);
    const whileOpen = await readTask(task.id);
    decisions.open.delete(task.id);
    const answered = await planning.markPlanned(task.id);

    expect(waiting).toEqual({ outcome: "waiting-for-a-decision", openDecisions: 1 });
    expect(whileOpen).toMatchObject({ state: "planning", planConfirmed: false });
    expect(answered.outcome).toBe("ready");
    expect((await readTask(task.id)).state).toBe("in-progress");
  });

  it("waits while a Decision on the Task is put to a person in Auto mode, and marks it Ready once they answer", async () => {
    const task = await proposedWithMakeAPlan(true);
    const decisions = work.app.get(TaskDecisionsForTests);
    decisions.routedInAutoMode.set(task.id, 1);
    const planning = work.app.get(PlanningService);

    const waiting = await planning.markPlanned(task.id);
    const whileOpen = await readTask(task.id);
    decisions.routedInAutoMode.delete(task.id);
    const answered = await planning.markPlanned(task.id);

    expect(waiting).toEqual({ outcome: "waiting-for-a-decision", openDecisions: 1 });
    expect(whileOpen).toMatchObject({ state: "planning", planConfirmed: false });
    expect(answered.outcome).toBe("ready");
  });

  it("only marks the Task planned when off, or with Plan with…, leaving the user to confirm", async () => {
    const off = await proposedWithMakeAPlan(false);
    const planWith = await proposedTask();
    work.published.length = 0;
    const planning = work.app.get(PlanningService);

    const markedOff = await planning.markPlanned(off.id);
    const markedPlanWith = await planning.markPlanned(planWith.id);

    expect([markedOff, markedPlanWith]).toEqual([
      { outcome: "for-the-user" },
      { outcome: "for-the-user" },
    ]);
    expect(await autoModeSetting()).toBe(false);
    for (const task of [off, planWith]) {
      expect(await readTask(task.id)).toMatchObject({
        state: "planning",
        autoMode: false,
        markedPlanned: true,
        planConfirmed: false,
      });
    }
    expect(webEventsOf(work)).toEqual([
      { type: "task.marked-planned", taskId: off.id },
      { type: "task.marked-planned", taskId: planWith.id },
    ]);
  });

  it("marks a Task Ready at once by its own switch turned on after an earlier mark_planned left it waiting", async () => {
    const task = await proposedTask();
    const planning = work.app.get(PlanningService);

    const waiting = await planning.markPlanned(task.id);
    await sendJson(work, "PUT", `/tasks/${task.id}/auto-mode`, { autoMode: true });

    expect(waiting).toEqual({ outcome: "for-the-user" });
    expect(await readTask(task.id)).toMatchObject({
      state: "in-progress",
      ownAutoMode: true,
      planConfirmed: true,
      definitionOfDoneConfirmed: true,
      pipelineId: "full",
    });
    const changes = await work.app.get(TaskRepository).stateChangesOf(task.id);
    expect(changes.find(({ to }) => to === "ready")).toMatchObject({
      from: "planning",
      by: {
        kind: "auto-mode",
        confirmed: [
          { part: "plan" },
          { part: "definition-of-done" },
          { part: "pipeline", pipelineId: "full" },
        ],
      },
    });
  });

  it("leaves a Task marked planned in Planning when its own switch turns on with a Decision open, or turns off", async () => {
    const [waitingForDecision, turnedOff] = [await proposedTask(), await proposedTask()];
    const planning = work.app.get(PlanningService);
    await planning.markPlanned(waitingForDecision.id);
    await planning.markPlanned(turnedOff.id);
    work.app.get(TaskDecisionsForTests).open.set(waitingForDecision.id, 1);

    await sendJson(work, "PUT", `/tasks/${waitingForDecision.id}/auto-mode`, { autoMode: true });
    await sendJson(work, "PUT", `/tasks/${turnedOff.id}/auto-mode`, { autoMode: false });

    for (const { id } of [waitingForDecision, turnedOff]) {
      expect(await readTask(id)).toMatchObject({
        state: "planning",
        markedPlanned: true,
        planConfirmed: false,
      });
    }
  });

  it("leaves a Task marked planned in Planning when its own switch turns on and its proposed Pipeline is refused", async () => {
    const library = projectPipelinesForTests(work.app);
    const own = await library.aProjectPipeline(projectId, await library.anOfficeWidePipeline());
    const task = await proposedTask();
    const planning = work.app.get(PlanningService);
    await planning.proposePipeline(
      task.id,
      { pipelineId: own.id, reason: "It follows the Project's own Stages." },
      THE_PLANNER,
    );
    await planning.markPlanned(task.id);
    await library.breakProjectPipeline(own);

    const switched = await sendJson(work, "PUT", `/tasks/${task.id}/auto-mode`, { autoMode: true });

    expect(switched.status).toBe(200);
    expect(await readTask(task.id)).toMatchObject({
      state: "planning",
      markedPlanned: true,
      ownAutoMode: true,
      planConfirmed: false,
      proposedPipeline: { pipelineId: own.id },
    });
  });

  it("marks a Task Ready again once Back to Backlog and start_planning have it planned anew", async () => {
    const task = await proposedWithMakeAPlan(false);
    const planning = work.app.get(PlanningService);
    await planning.markPlanned(task.id);
    await sendJson(work, "POST", `/tasks/${task.id}/back-to-backlog`);
    await sendJson(work, "PUT", `/tasks/${task.id}/auto-mode`, { autoMode: true });

    const inBacklog = await readTask(task.id);
    await planning.startPlanningInThread(task.id, THE_PLANNER);
    const accepted = await planning.markPlanned(task.id);

    expect(inBacklog).toMatchObject({ state: "backlog", markedPlanned: false });
    expect(accepted.outcome).toBe("ready");
    expect(await readTask(task.id)).toMatchObject({
      state: "in-progress",
      planConfirmed: true,
      definitionOfDoneConfirmed: true,
      pipelineId: "full",
    });
  });

  it("follows its Initiative's switch, which the Task's own switch overrides", async () => {
    const initiative = await shape(await capture());
    const [follows, overrides] = [await addTask(initiative), await addTask(initiative)];
    await postToInitiative(initiative, "confirm");
    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });
    await sendJson(work, "PUT", `/tasks/${overrides.id}/auto-mode`, { autoMode: false });
    const planning = work.app.get(PlanningService);
    for (const { id } of [follows, overrides]) {
      await toPlanning(id);
      await proposeParts(id);
    }

    const followed = await planning.markPlanned(follows.id);
    const overridden = await planning.markPlanned(overrides.id);

    expect(followed.outcome).toBe("ready");
    expect(overridden).toEqual({ outcome: "for-the-user" });
    expect(await readTask(follows.id)).toMatchObject({
      state: "in-progress",
      autoMode: true,
      autoModeFrom: "initiative",
    });
    expect(await readTask(overrides.id)).toMatchObject({
      state: "planning",
      autoMode: false,
      autoModeFrom: "task",
    });
  });

  it("marks Ready at once the planned Tasks that follow an Initiative switched on, leaving the others where they are", async () => {
    const initiative = await shape(await capture());
    const [planned, overrides, notMarked, withDecision, inBacklog] = [
      await addTask(initiative),
      await addTask(initiative),
      await addTask(initiative),
      await addTask(initiative),
      await addTask(initiative),
    ];
    await postToInitiative(initiative, "confirm");
    await sendJson(work, "PUT", `/tasks/${overrides.id}/auto-mode`, { autoMode: false });
    const planning = work.app.get(PlanningService);
    for (const { id } of [planned, overrides, notMarked, withDecision]) {
      await toPlanning(id);
      await proposeParts(id);
    }
    for (const { id } of [planned, overrides, withDecision]) await planning.markPlanned(id);
    work.app.get(TaskDecisionsForTests).open.set(withDecision.id, 1);

    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });

    expect(await readTask(planned.id)).toMatchObject({
      state: "in-progress",
      autoModeFrom: "initiative",
      planConfirmed: true,
      definitionOfDoneConfirmed: true,
      pipelineId: "full",
    });
    const changes = await work.app.get(TaskRepository).stateChangesOf(planned.id);
    expect(changes.find(({ to }) => to === "ready")).toMatchObject({
      from: "planning",
      by: {
        kind: "auto-mode",
        confirmed: [
          { part: "plan" },
          { part: "definition-of-done" },
          { part: "pipeline", pipelineId: "full" },
        ],
      },
    });
    for (const { id } of [overrides, withDecision]) {
      expect(await readTask(id)).toMatchObject({ state: "planning", markedPlanned: true });
    }
    expect(await readTask(notMarked.id)).toMatchObject({
      state: "planning",
      markedPlanned: false,
    });
    expect(await readTask(inBacklog.id)).toMatchObject({ state: "backlog" });
  });

  it("moves no Task as an Initiative's switch turns off", async () => {
    const initiative = await shape(await capture());
    const task = await addTask(initiative);
    await postToInitiative(initiative, "confirm");
    await toPlanning(task.id);
    await proposeParts(task.id);
    await work.app.get(PlanningService).markPlanned(task.id);
    const decisions = work.app.get(TaskDecisionsForTests);
    decisions.open.set(task.id, 1);
    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });
    decisions.open.delete(task.id);

    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: false });

    expect(await readTask(task.id)).toMatchObject({ state: "planning", markedPlanned: true });
  });

  it("marks Ready at once a planned Task that joins an Initiative in Auto mode", async () => {
    const initiative = await shape(await capture());
    await postToInitiative(initiative, "confirm");
    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });
    const task = await proposedTask();
    await work.app.get(PlanningService).markPlanned(task.id);

    const joined = await sendJson(work, "PUT", `/initiatives/${initiative.id}/tasks/${task.id}`);

    expect(joined.status).toBe(200);
    expect(await readTask(task.id)).toMatchObject({
      state: "in-progress",
      autoModeFrom: "initiative",
    });
  });

  it("answers for one Task or many through AutoModes, reading each Initiative once", async () => {
    const initiative = await shape(await capture());
    const inInitiative = await addTask(initiative);
    const alone = await create();
    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });
    const autoModes = work.app.get(AutoModes);

    const many = await autoModes.ofTasks([
      { id: inInitiative.id, ownAutoMode: null, initiativeId: initiative.id },
      { id: alone.id, ownAutoMode: true, initiativeId: undefined },
    ]);

    expect(many.get(inInitiative.id)).toEqual({ on: true, from: "initiative" });
    expect(many.get(alone.id)).toEqual({ on: true, from: "task" });
    expect(await autoModes.ofTask(inInitiative.id)).toEqual({ on: true, from: "initiative" });
  });

  it("answers Off, from no switch, for a Task in no Initiative with none of its own", async () => {
    await work.app.get(WorkSettings).changeAutoMode(true);
    const task = await create();

    expect(await readTask(task.id)).toMatchObject({
      autoMode: false,
      ownAutoMode: null,
      autoModeFrom: "none",
    });
  });

  it("sets the Task's own switch only when the choice changes its Auto mode, keeping the choice in History", async () => {
    const initiative = await shape(await capture());
    const follows = await addTask(initiative);
    await postToInitiative(initiative, "confirm");
    await sendJson(work, "PUT", `/initiatives/${initiative.id}/auto-mode`, { autoMode: true });
    const alone = await create();

    await sendJson(work, "POST", `/tasks/${follows.id}/make-a-plan`, { autoMode: true });
    await sendJson(work, "POST", `/tasks/${alone.id}/make-a-plan`, { autoMode: true });

    expect(await readTask(follows.id)).toMatchObject({
      ownAutoMode: null,
      autoModeFrom: "initiative",
    });
    expect(await readTask(alone.id)).toMatchObject({ ownAutoMode: true, autoModeFrom: "task" });
    const history = historySchema.parse(
      await (await sendJson(work, "GET", `/tasks/${alone.id}/history`)).json(),
    );
    expect(history.filter(({ kind }) => kind === "auto-mode")).toMatchObject([
      { kind: "auto-mode", autoMode: true },
    ]);
  });

  it("merges the Task's git-state operations into its History by when each started", async () => {
    const task = await create();
    const created = (await work.app.get(TaskRepository).stateChangesOf(task.id))[0]!.at;
    (work.app.get(ProjectGitStateOperations) as ProjectGitStateOperationsForTests).named.set(
      task.id,
      [
        aNamedGitStateOperation(task.id, {
          operation: "discard-task-changes",
          before: { head: "abc", branch: `office/${task.id}`, paths: ["src/a.ts"] },
          askedBy: "00000000-0000-4000-8000-000000000001",
          askedByName: "Ann Lee",
          allowedBy: "cto",
          startedAt: new Date(created.getTime() + HOUR),
        }),
      ],
    );

    const history = historySchema.parse(
      await (await sendJson(work, "GET", `/tasks/${task.id}/history`)).json(),
    );

    expect(history.map(({ kind }) => kind)).toEqual(["state-change", "git-state-operation"]);
    expect(history[1]).toEqual({
      kind: "git-state-operation",
      at: new Date(created.getTime() + HOUR).toISOString(),
      operation: "discard-task-changes",
      outcome: "done",
      by: "the person in the Role developer",
      askedBy: "the user Ann Lee",
      allowedBy: "the person in the Role cto",
      why: "Another Task needs the branch.",
      folder: `/worktrees/${task.id}`,
      branch: `office/${task.id}`,
      head: "abc",
      paths: ["src/a.ts"],
      detail: null,
    });
  });

  it("keeps a merge Publish made in Auto mode in History as made by Auto mode, and announces it", async () => {
    const task = await create();
    work.published.length = 0;

    await work.app.get(TaskService).recordAutoModeMerge(task.id, {
      into: { remote: "origin", branch: "main" },
      commit: "1a2b3c4d".repeat(5),
      subject: "Rename a device",
      overrodePullRequest: true,
    });

    const history = historySchema.parse(
      await (await sendJson(work, "GET", `/tasks/${task.id}/history`)).json(),
    );
    expect(history.filter(({ kind }) => kind === "auto-mode-action")).toMatchObject([
      {
        kind: "auto-mode-action",
        action: "merged",
        into: "main",
        remote: "origin",
        commit: "1a2b3c4d".repeat(5),
        subject: "Rename a device",
        overrodePullRequest: true,
      },
    ]);
    expect(webEventsOf(work)).toContainEqual({ type: "task.auto-mode-merged", taskId: task.id });
  });

  it("is refused, with the reasons, outside Planning or before the parts and a Pipeline are written", async () => {
    const task = await create();
    const planning = work.app.get(PlanningService);
    const inBacklog = await planning.markPlanned(task.id).catch((error: unknown) => error);
    await sendJson(work, "POST", `/tasks/${task.id}/make-a-plan`, { autoMode: true });
    const unwritten = await planning.markPlanned(task.id).catch((error: unknown) => error);

    expect(inBacklog).toEqual(
      new TaskRefused([
        "A Task is marked planned while it is in Planning; this one is in Backlog.",
      ]),
    );
    expect(unwritten).toEqual(
      new TaskRefused([
        "Write the Plan first, with write_plan.",
        "Write the Definition of Done first, with write_definition_of_done.",
        "The Task has no Pipeline yet: propose a Pipeline with propose_pipeline first.",
      ]),
    );
    expect((await readTask(task.id)).state).toBe("planning");
  });
});

describe("PUT /api/tasks/:id/plan, /definition-of-done and /pipeline", () => {
  it("saves a Definition of Done without confirming it, then confirms both parts and the proposed Pipeline", async () => {
    const task = await proposedTask();
    work.published.length = 0;

    const saved = await sendJson(work, "PUT", `/tasks/${task.id}/definition-of-done`, {
      definitionOfDone: ["Signing in returns to the page asked for.", "No redirect loop."],
    });
    const confirmedPlan = await sendJson(work, "POST", `/tasks/${task.id}/plan/confirm`);
    await sendJson(work, "POST", `/tasks/${task.id}/definition-of-done/confirm`);
    const confirmedPipeline = await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, {
      pipelineId: "full",
    });

    expect(taskSchema.parse(await saved.json()).definitionOfDoneConfirmed).toBe(false);
    expect(confirmedPlan.status).toBe(200);
    expect(taskSchema.parse(await confirmedPipeline.json())).toMatchObject({
      planConfirmed: true,
      definitionOfDone: ["Signing in returns to the page asked for.", "No redirect loop."],
      definitionOfDoneConfirmed: true,
      pipelineId: "full",
      proposedPipeline: null,
    });
    expect(webEventsOf(work)).toEqual([
      { type: "task.definition-of-done-saved", taskId: task.id },
      { type: "task.plan-confirmed", taskId: task.id },
      { type: "task.definition-of-done-confirmed", taskId: task.id },
      { type: "task.pipeline-confirmed", taskId: task.id, pipelineId: "full" },
    ]);
  });
});

describe("POST /api/tasks/:id/ready", () => {
  it("is refused with the reasons until the Plan and the Definition of Done are confirmed and a Pipeline is chosen", async () => {
    const unplanned = await create();
    await plan(unplanned.id);
    const proposed = await proposedTask();

    const early = await sendJson(work, "POST", `/tasks/${unplanned.id}/ready`);
    const unconfirmed = await sendJson(work, "POST", `/tasks/${proposed.id}/ready`);

    expect(early.status).toBe(422);
    expect(workRefusalSchema.parse(await early.json()).reasons).toEqual([
      "A Task needs a Plan before it can be Ready.",
      "A Task needs a Definition of Done before it can be Ready.",
      "Choose a Pipeline before the Task can be Ready.",
    ]);
    expect(workRefusalSchema.parse(await unconfirmed.json()).reasons).toEqual([
      "Confirm the Plan before the Task can be Ready.",
      "Confirm the Definition of Done before the Task can be Ready.",
      "Take or decline the proposed Pipeline before the Task can be Ready.",
    ]);
  });

  it("marks an unplanned Task Ready when the user confirms its parts as they stand, and not with no body", async () => {
    const task = await create();
    await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, { pipelineId: "quick-fix" });

    const withoutBody = await sendJson(work, "POST", `/tasks/${task.id}/ready`);
    work.published.length = 0;
    const confirming = await sendJson(work, "POST", `/tasks/${task.id}/ready`, {
      confirmPlanAndDefinitionOfDone: true,
    });

    expect(workRefusalSchema.parse(await withoutBody.json()).reasons).toEqual([
      "A Task needs a Plan before it can be Ready.",
      "A Task needs a Definition of Done before it can be Ready.",
    ]);
    expect(confirming.status).toBe(200);
    expect(taskSchema.parse(await confirming.json())).toMatchObject({
      state: "ready",
      plan: "",
      planConfirmed: true,
      definitionOfDone: [],
      definitionOfDoneConfirmed: true,
    });
    expect(webEventsOf(work)).toEqual([
      { type: "task.plan-confirmed", taskId: task.id },
      { type: "task.definition-of-done-confirmed", taskId: task.id },
      { type: "task.state-changed", taskId: task.id, from: "backlog", to: "ready" },
    ]);
  });

  it("still refuses confirming the parts while no Pipeline is chosen", async () => {
    const task = await create();

    const response = await sendJson(work, "POST", `/tasks/${task.id}/ready`, {
      confirmPlanAndDefinitionOfDone: true,
    });

    expect(workRefusalSchema.parse(await response.json()).reasons).toEqual([
      "Choose a Pipeline before the Task can be Ready.",
    ]);
    expect(await readTask(task.id)).toMatchObject({ state: "backlog", planConfirmed: false });
  });
});

describe("POST /api/tasks/:id/move", () => {
  it("moves a Task in Backlog to the Project with no Pipeline, keeps the Move and announces it", async () => {
    const task = await create();
    await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, { pipelineId: "full" });
    await saveAndConfirmParts(task.id);
    work.published.length = 0;

    expect(await moveProblems(task.id)).toEqual([]);
    const response = await sendJson(
      work,
      "POST",
      `/tasks/${task.id}/move`,
      { projectId: otherProject() },
      signedInAs(ANOTHER_SIGNED_IN_FOR_TESTS),
    );

    expect(response.status).toBe(200);
    const moved = taskSchema.parse(await response.json());
    expect(moved).toMatchObject({
      projectId: otherProject(),
      pipelineId: null,
      state: "backlog",
      plan: "Mine.",
      planConfirmed: false,
      definitionOfDone: ["Mine."],
      definitionOfDoneConfirmed: false,
    });
    expect(moved.projectMoves).toEqual([
      { from: projectId, to: otherProject(), at: expect.any(String), by: BEN_ITO },
    ]);
    expect(await readTask(task.id)).toEqual(moved);
    expect(webEventsOf(work)).toEqual([
      {
        type: "task.moved-to-project",
        taskId: task.id,
        fromProjectId: projectId,
        toProjectId: otherProject(),
      },
    ]);
  });

  it("gives a Project new to an Active Initiative None, so no branch or command check there", async () => {
    const title = `Move sync ${randomUUID().slice(0, 8)}`;
    const idea = ideaSchema.parse(
      await (await sendJson(work, "POST", "/ideas", { title, notes: "", projectId: null })).json(),
    );
    const initiative = await shape(idea);
    const task = await addTask(initiative, projectId);
    await addTask(initiative, projectId);
    const { shortName } = initiativeSchema.parse(
      await (
        await sendJson(work, "PUT", `/initiatives/${initiative.id}/pipeline`, {
          projectId,
          pipelineId: "full",
        })
      ).json(),
    );
    await sendJson(work, "POST", `/initiatives/${initiative.id}/confirm`);
    const lacking = `project-${randomUUID()}`;
    work.app.get(KnownProjectsForTests).commands.set(lacking, []);

    const check = await sendJson(work, "GET", `/tasks/${task.id}/move?projectId=${lacking}`);
    const moved = await move(task.id, lacking);

    expect(taskMoveCheckSchema.parse(await check.json()).problems).toEqual([]);
    expect(moved.status).toBe(200);
    expect(work.app.get(ProjectInitiativeBranchesForTests).made).toEqual([
      `${projectId}/initiative/${shortName}`,
    ]);
  });
});

describe("Start", () => {
  /** Started Tasks count against the Office-wide limit for every test file, so each is dropped. */
  const startedIds: string[] = [];

  afterEach(async () => {
    for (const id of startedIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
  });

  async function start(taskId: string): Promise<Response> {
    const response = await sendJson(work, "POST", `/tasks/${taskId}/start`);
    if (response.ok) startedIds.push(taskId);
    return response;
  }

  it("moves a Ready Task to In progress and announces it", async () => {
    const task = await readyTask();
    expect(await startCheck(task.id)).toEqual(nothing);
    work.published.length = 0;

    const response = await start(task.id);

    expect(response.status).toBe(200);
    expect(startAnswerSchema.parse(await response.json())).toMatchObject({
      task: { state: "in-progress" },
      queued: null,
    });
    expect(webEventsOf(work)).toEqual([{ type: "task.started", taskId: task.id }]);
  });

  it("refuses a Task on a Project Pipeline Broken before The Office updated, naming it and why, unless its Stages were edited for it", async () => {
    const library = projectPipelinesForTests(work.app);
    const base = await library.anOfficeWidePipeline();
    const own = await library.aProjectPipeline(projectId, base);
    const task = await proposedTask();
    await saveAndConfirmParts(task.id, MY_PLAN);
    await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, { pipelineId: own.id });
    await sendJson(work, "POST", `/tasks/${task.id}/ready`);
    await library.breakProjectPipeline(own);
    const brokenRefusal = `${own.name} was Broken before The Office updated: Inserts Verify on Linux after Tests, which its base Pipeline no longer has. Save it once in The ${projectId}'s Pipelines, or choose another Pipeline.`;

    const check = await startCheck(task.id);
    const refused = await start(task.id);
    work.app.get(TaskStageEdits).register(async (taskId) => taskId === task.id);
    const edited = await startCheck(task.id);
    work.app.get(TaskStageEdits).register(async () => false);

    expect(check.refusals).toEqual([brokenRefusal]);
    expect(workRefusalSchema.parse(await refused.json()).reasons).toEqual([brokenRefusal]);
    expect(edited.refusals).toEqual([]);
  });

  it("lets the user keep a Task's Pipeline that was Broken before The Office updated, declining a proposal of another", async () => {
    const library = projectPipelinesForTests(work.app);
    const base = await library.anOfficeWidePipeline();
    const own = await library.aProjectPipeline(projectId, base);
    const task = await proposedTask();
    await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, { pipelineId: own.id });
    await library.breakProjectPipeline(own);
    const planning = work.app.get(PlanningService);
    await planning.proposePipeline(
      task.id,
      { pipelineId: "full", reason: "It changes code." },
      THE_PLANNER,
    );

    const kept = await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, { pipelineId: own.id });
    const chosen = await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, {
      pipelineId: "full",
    });
    const choosingBroken = await sendJson(work, "PUT", `/tasks/${task.id}/pipeline`, {
      pipelineId: own.id,
    });

    expect(taskSchema.parse(await kept.json())).toMatchObject({
      pipelineId: own.id,
      proposedPipeline: null,
    });
    expect(chosen.status).toBe(200);
    expect(choosingBroken.status).toBe(422);
  });

  it("refuses a Task that isn't Ready", async () => {
    const task = await create();

    const refused = await start(task.id);

    expect(workRefusalSchema.parse(await refused.json()).reasons).toEqual([
      "Only a Ready Task can start; this one is in Backlog.",
    ]);
  });

  it("names the blockers still holding a Task back as waits, until they are dropped", async () => {
    const blocker = await create({ title: "Queue schema" });
    const task = await readyTask();
    await addDependency(task.id, blocker.id);

    const check = await startCheck(task.id);
    await sendJson(work, "POST", `/tasks/${blocker.id}/drop`);

    expect(check).toEqual({
      ...nothing,
      waits: ['Blocked by "Queue schema", which must be Done first.'],
      blockers: [{ taskId: blocker.id, title: "Queue schema" }],
    });
    expect(await startCheck(task.id)).toEqual(nothing);
    expect((await start(task.id)).status).toBe(200);
  });

  it("pauses, stops and resumes a started Task, announcing each", async () => {
    const task = await readyTask();
    await start(task.id);
    work.published.length = 0;

    const paused = await sendJson(work, "POST", `/tasks/${task.id}/pause`);
    const stopped = await sendJson(work, "POST", `/tasks/${task.id}/stop`);
    const resumed = await sendJson(work, "POST", `/tasks/${task.id}/resume`);

    expect(paused.status).toBe(200);
    expect(taskSchema.parse(await paused.json()).state).toBe("paused");
    expect(taskSchema.parse(await stopped.json()).state).toBe("paused");
    expect(taskSchema.parse(await resumed.json()).state).toBe("in-progress");
    expect(webEventsOf(work)).toEqual([
      { type: "task.paused", taskId: task.id },
      { type: "task.stopped", taskId: task.id },
      { type: "task.resumed", taskId: task.id },
    ]);
  });
});

/** How many times a release reads a Task by its id, a Pipeline and a Project. */
async function readsWhileReleasing(): Promise<number[]> {
  const reads = [
    vi.spyOn(work.app.get(TaskRepository), "find"),
    vi.spyOn(work.app.get(KnownPipelines), "read"),
    vi.spyOn(work.app.get(KnownProjects), "find"),
  ];
  await work.app.get(QueueService).release();
  const counts = reads.map((read) => read.mock.calls.length);
  for (const read of reads) read.mockRestore();
  return counts;
}

describe("The queue", () => {
  const ONLY_DESK = "The Office-wide limit is reached: the only desk is in use.";
  /** Started and queued Tasks hold desks and places for every test file, so each is dropped. */
  const ownIds: string[] = [];

  afterEach(async () => {
    for (const id of ownIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
  });

  async function ownReadyTask(writing: PlanChange = MY_PLAN): Promise<Task> {
    const task = await readyTask(writing);
    ownIds.push(task.id);
    return task;
  }

  /** One Task in progress and the Office-wide limit lowered to 1, so the next Start only waits. */
  async function deskTaken(): Promise<Task> {
    const first = await ownReadyTask();
    await requestStart(first.id);
    await sendJson(work, "PUT", "/settings/office-wide-limit", { officeWideLimit: 1 });
    return first;
  }

  /** The test's own Tasks in the queue, first place first. */
  async function ownQueue(): Promise<string[]> {
    const queue = await listedQueue();
    return queue.map(({ taskId }) => taskId).filter((taskId) => ownIds.includes(taskId));
  }

  it("queues a Task only the limit holds, and starts it by itself once the started one is Done", async () => {
    const first = await deskTaken();
    const second = await ownReadyTask();
    work.published.length = 0;

    const check = await startCheck(second.id);
    const response = await requestStart(second.id);
    const answer = startAnswerSchema.parse(await response.json());

    expect(check).toEqual({
      ...nothing,
      waits: [ONLY_DESK],
      pastLimits: { passes: ["Office-wide limit reached (1)"], refusals: [] },
    });
    expect(response.status).toBe(200);
    expect(answer.task.state).toBe("ready");
    // The Office-wide limit isn't usage's.
    const shortly = {
      reasons: [ONLY_DESK],
      shortReasons: ["Office-wide limit reached (1)"],
      usageShortReasons: [],
      heldByOtherWork: false,
    };
    expect(answer.queued).toMatchObject({ taskId: second.id, ...shortly });
    expect(webEventsOf(work)).toEqual([{ type: "task.queued", taskId: second.id }]);
    expect(await ownQueue()).toEqual([second.id]);
    expect((await listedQueue()).find(({ taskId }) => taskId === second.id)).toMatchObject(shortly);

    work.published.length = 0;
    await finish(first.id);

    expect((await readTask(second.id)).state).toBe("in-progress");
    expect(await ownQueue()).toEqual([]);
    expect(webEventsOf(work)).toContainEqual({
      type: "task.left-queue",
      taskId: second.id,
      why: "started",
      refusals: [],
    });
  });

  it("starts a queued Task the limit holds at once when started past the limits, leaving the queue", async () => {
    await deskTaken();
    const second = await ownReadyTask();
    await requestStart(second.id);
    expect(await ownQueue()).toEqual([second.id]);

    const response = await requestStart(second.id, { onLimits: "start-anyway" });
    const answer = startAnswerSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(answer.task.state).toBe("in-progress");
    expect(answer.queued).toBeNull();
    expect(await ownQueue()).toEqual([]);

    const { moves, queueStays } = await work.app.get(TaskTimelineTimes).timesOf(second.id);
    expect(queueStays).toEqual([
      expect.objectContaining({
        joinedAt: expect.any(Date),
        leftAt: expect.any(Date),
        waits: [expect.objectContaining({ from: queueStays[0]?.joinedAt.toISOString() })],
      }),
    ]);
    expect(moves.at(-1)).toMatchObject({ from: "ready", to: "in-progress", byTheQueue: false });
  });

  it("takes away a never-started Task that had been in the queue", async () => {
    await deskTaken();
    const { id } = await ownReadyTask();
    await requestStart(id);
    expect(await work.app.get(QueueRepository).takeOut(id)).toBe(true);

    expect(await work.app.get(TaskRepository).discardNeverStarted(id)).toBe(true);
    expect(await work.app.get(TaskRepository).find(id)).toBeUndefined();
  });

  /** `count` of the test's own Ready Tasks queued behind the taken desk. */
  async function queueOf(count: number): Promise<void> {
    for (let index = 0; index < count; index += 1) {
      await requestStart((await ownReadyTask()).id);
    }
  }

  it("weighs the queued Tasks reading their Pipeline and Project once, however many wait", async () => {
    await deskTaken();
    await queueOf(1);
    const few = await readsWhileReleasing();

    await queueOf(5);
    const many = await readsWhileReleasing();

    expect(await ownQueue()).toHaveLength(6);
    // No Task read one by one; the Pipeline and the Project read once, however many share them.
    expect(many).toEqual(few);
    expect(many[0]).toBe(0);
  });

  describe("with blockers", () => {
    it("queues a blocked Task though a desk is free, and starts it by itself once the blocker is Done", async () => {
      const blocker = await ownReadyTask();
      const task = await ownReadyTask();
      await addDependency(task.id, blocker.id);

      const response = await requestStart(task.id);
      const answer = startAnswerSchema.parse(await response.json());
      await sendJson(work, "PUT", "/settings/office-wide-limit", { officeWideLimit: 12 });
      const stillQueued = await ownQueue();
      await requestStart(blocker.id);
      const queuedWhileItRuns = await ownQueue();
      await finish(blocker.id);

      expect(answer).toMatchObject({
        task: { state: "ready" },
        queued: { taskId: task.id, reasons: [blockedBy(blocker.title)], behind: [] },
      });
      expect(stillQueued).toEqual([task.id]);
      expect(queuedWhileItRuns).toEqual([task.id]);
      expect((await readTask(task.id)).state).toBe("in-progress");
      expect(await ownQueue()).toEqual([]);
    });
  });
});

describe("The fire alarm", { timeout: MANY_REQUESTS_TEST_MS }, () => {
  /** The test's own alarm: the stored one holds every file's Starts. */
  let fireAlarm: FireAlarmRepositoryForTests;
  const ownIds: string[] = [];

  beforeEach(async () => {
    await work.app.close();
    fireAlarm = new FireAlarmRepositoryForTests();
    const settings = new WorkSettingsForTests();
    await settings.changeOfficeWideLimit(12);
    work = await startWorkApplication(officeData, [
      { provide: WorkSettings, useValue: settings },
      { provide: FireAlarmRepository, useValue: fireAlarm },
      ownProjectsQueue(() => [projectId]),
      ownProjectTasks(),
    ]);
  });

  afterEach(async () => {
    // Off first, so the drops' release weighs every file's queue as it is.
    fireAlarm.turnOff();
    for (const id of ownIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
  });

  async function startedTask(): Promise<Task> {
    const task = await readyTask();
    ownIds.push(task.id);
    expect((await sendJson(work, "POST", `/tasks/${task.id}/start`)).status).toBe(200);
    return task;
  }

  it("pauses each Task in progress or waiting as paused by it, leaving the user's Pause theirs", async () => {
    const working = await startedTask();
    const waiting = await startedTask();
    await work.app.get(TaskService).changeState(waiting.id, "waiting-on-you");
    const paused = await startedTask();
    await sendJson(work, "POST", `/tasks/${paused.id}/pause`);
    work.published.length = 0;

    await sound();
    await sound();

    expect(await storedTask(working.id)).toMatchObject({ state: "paused", pausedBy: "alarm" });
    expect(await storedTask(waiting.id)).toMatchObject({ state: "paused", pausedBy: "alarm" });
    expect(await storedTask(paused.id)).toMatchObject({ state: "paused", pausedBy: undefined });
    expect(work.published.filter((event) => event instanceof AlarmSounded)).toHaveLength(1);
    const pausedEvents = work.published
      .filter((event) => event instanceof TaskPaused)
      .map(({ taskId, from, by }) => ({ taskId, from, by }));
    // In no particular order: the started Tasks are read as the database gives them.
    expect(pausedEvents).toHaveLength(2);
    expect(pausedEvents).toEqual(
      expect.arrayContaining([
        { taskId: working.id, from: "in-progress", by: "alarm" },
        { taskId: waiting.id, from: "waiting-on-you", by: "alarm" },
      ]),
    );
  });

  it("sounded after the current Stages or Tasks, pauses no Task, sets no hard stop and still queues Start", async () => {
    for (const way of ["after-stages", "after-tasks"] as const) {
      const working = await startedTask();
      work.published.length = 0;

      const response = await sound(way);

      expect(fireAlarmSchema.parse(await response.json())).toMatchObject({ on: true, way });
      expect(await storedTask(working.id)).toMatchObject({ state: "in-progress" });
      expect(work.published.filter((event) => event instanceof TaskPaused)).toEqual([]);
      expect(work.published.find((event) => event instanceof AlarmSounded)).toMatchObject({
        way,
        hardStopAt: undefined,
      });
      const queued = await readyTask();
      ownIds.push(queued.id);
      await sendJson(work, "POST", `/tasks/${queued.id}/start`);
      expect((await readTask(queued.id)).state).toBe("ready");
      fireAlarm.turnOff();
    }
  });

  it("is made stricter, ASAP pausing the started Tasks then, and refuses a softer way", async () => {
    const working = await startedTask();
    const since = (await (await sound("after-tasks")).json()) as { since: string };
    work.published.length = 0;

    expect((await sound("after-stages")).status).toBe(200);
    const asap = await sound("asap");

    expect(fireAlarmSchema.parse(await asap.json())).toEqual({
      on: true,
      since: since.since,
      way: "asap",
    });
    expect(await storedTask(working.id)).toMatchObject({ state: "paused", pausedBy: "alarm" });
    const sounded = work.published.filter((event) => event instanceof AlarmSounded);
    expect(sounded.map(({ way }) => way)).toEqual(["after-stages", "asap"]);
    expect(sounded[1]?.hardStopAt).toBeInstanceOf(Date);
    const refused = await sound("after-tasks");
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      reasons: ["The fire alarm is on in a stricter way: only the all clear eases it."],
    });
  });

  it("holds a Task at its Stage boundary after the current Stages, and lets it walk after the current Tasks", async () => {
    const working = await startedTask();
    await sound("after-tasks");
    expect(await work.app.get(TaskService).holdForFireAlarm(working.id)).toBe(false);

    await sound("after-stages");

    expect(await work.app.get(TaskService).holdForFireAlarm(working.id)).toBe(true);
    expect(await storedTask(working.id)).toMatchObject({ state: "paused", pausedBy: "alarm" });
    expect((await sendJson(work, "POST", `/tasks/${working.id}/resume`)).status).toBe(422);
  });

  it("gives the all clear: each Task it paused resumes unless held or dropped, and the queue is released", async () => {
    const resumed = await startedTask();
    const held = await startedTask();
    const dropped = await startedTask();
    await sound();
    const queued = await readyTask();
    ownIds.push(queued.id);
    await sendJson(work, "POST", `/tasks/${queued.id}/start`);
    work.published.length = 0;

    const response = await sendJson(work, "POST", "/fire-alarm/all-clear", {
      hold: [held.id],
      drop: [dropped.id],
    });

    expect(response.status).toBe(200);
    expect(fireAlarmSchema.parse(await response.json())).toEqual({ on: false });
    expect(await storedTask(resumed.id)).toMatchObject({
      state: "in-progress",
      pausedBy: undefined,
    });
    expect(await storedTask(held.id)).toMatchObject({ state: "paused", pausedBy: undefined });
    expect(await storedTask(dropped.id)).toMatchObject({ state: "dropped" });
    expect((await readTask(queued.id)).state).toBe("in-progress");
    const given = work.published.find((event) => event instanceof AllClearGiven);
    expect(given).toMatchObject({
      resumed: [resumed.id],
      held: [held.id],
      dropped: [dropped.id],
    });
    expect(webEventsOf(work)).toEqual(
      expect.arrayContaining([
        { type: "task.resumed", taskId: resumed.id },
        { type: "task.paused", taskId: held.id },
        { type: "task.state-changed", taskId: dropped.id, from: "paused", to: "dropped" },
      ]),
    );
  });
});

describe("Window caps", () => {
  const ownIds: string[] = [];

  afterEach(async () => {
    // A test that stopped the clock lets it go, so the Daily caps' faked midday reaches the Start.
    (work.app.get(Schedule) as ManualSchedule).followSystemTime();
    for (const id of ownIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
  });

  /** A Ready Task expected to use 6% of the 5-hour window, by the Planner's tokens. */
  async function sixPercentTask(): Promise<Task> {
    const task = await estimatedTask(60_000);
    ownIds.push(task.id);
    return task;
  }

  it("weighs two Starts on one reading together, and starts the second on the next reading", async () => {
    await windowRead(80, 3 * HOUR);
    const first = await sixPercentTask();
    const second = await sixPercentTask();

    await requestStart(first.id);
    const answer = startAnswerSchema.parse(await (await requestStart(second.id)).json());

    expect((await readTask(first.id)).state).toBe("in-progress");
    expect(answer.queued?.reasons).toEqual([
      expect.stringMatching(
        /^The Claude Code engine's 5-hour window would pass its 90% cap: 80% used, 6% expected of the Tasks started since it was read and 6% of this Task\. It resets \{at:[^}]+\}\.$/,
      ),
    ]);

    await newReading();

    expect((await readTask(second.id)).state).toBe("in-progress");
  });

  describe("with a Stand-in Engine", () => {
    /** A second Claude Code account, listed as the Stand-in Engine, serving the same models. */
    const PERSONAL: Engine = { ...FIRST_CLAUDE_CODE_ENGINE, id: "personal", name: "Personal" };
    const CASCADE_CAP =
      /^The Claude Code engine's 5-hour window would pass its 90% cap: 95% used, .*6% of this Task\. It resets \{at:[^}]+\}\.$/;

    beforeEach(async () => {
      // Engine settings of the test's own, so no other file's Start reads the Stand-in Engine.
      await work.app.close();
      const engines = new EngineSettingsForTests({
        engines: [FIRST_CLAUDE_CODE_ENGINE, PERSONAL],
        standInEngines: [PERSONAL.id],
      });
      work = await startWorkApplication(officeData, [
        { provide: WorkSettings, useValue: new WorkSettingsForTests() },
        { provide: EngineModels, useValue: new EngineModels(engines) },
        ownProjectsQueue(() => [projectId]),
        ownProjectTasks(),
      ]);
    });

    it("starts a Task its cascade engine's Window cap holds on the Stand-in Engine with room", async () => {
      await windowRead(95, 3 * HOUR);
      await windowRead(10, 3 * HOUR, PERSONAL.id);
      const task = await sixPercentTask();

      const answer = startAnswerSchema.parse(await (await requestStart(task.id)).json());

      expect(answer.queued).toBeNull();
      const started = await readTask(task.id);
      expect(started.state).toBe("in-progress");
      expect(started.engineStandIns).toEqual([
        {
          engineId: FIRST_CLAUDE_CODE_ENGINE.id,
          engineName: FIRST_CLAUDE_CODE_ENGINE.name,
          standInId: PERSONAL.id,
          standInName: "Personal",
          reason: expect.stringMatching(CASCADE_CAP),
          short: expect.any(String),
        },
      ]);
    });

    it("queues a Start when the Stand-in Engine would pass its own cap too", async () => {
      await windowRead(95, 3 * HOUR);
      await windowRead(88, 3 * HOUR, PERSONAL.id);
      const task = await sixPercentTask();

      const answer = startAnswerSchema.parse(await (await requestStart(task.id)).json());

      expect(answer.queued?.reasons).toEqual([
        expect.stringMatching(CASCADE_CAP),
        expect.stringMatching(/^No Stand-in Engine has room either: Personal: .+\.$/),
      ]);
      expect((await readTask(task.id)).engineStandIns).toEqual([]);
    });

    it("weighs the Project's own Stand-in Engine list over the Office's", async () => {
      await windowRead(95, 3 * HOUR);
      await windowRead(10, 3 * HOUR, PERSONAL.id);
      work.app.get(KnownEngineCascadeForTests).ownStandIns.set(projectId, []);
      const task = await sixPercentTask();

      const answer = startAnswerSchema.parse(await (await requestStart(task.id)).json());

      expect(answer.queued?.reasons).toEqual([expect.stringMatching(CASCADE_CAP)]);
      expect((await readTask(task.id)).engineStandIns).toEqual([]);
    });

    it("weighs a Task started on the Stand-in Engine against its window, not the cascade's", async () => {
      await windowRead(95, 3 * HOUR);
      await windowRead(80, 3 * HOUR, PERSONAL.id);
      const first = await sixPercentTask();
      const second = await sixPercentTask();

      await requestStart(first.id);
      const answer = startAnswerSchema.parse(await (await requestStart(second.id)).json());

      // Personal alone has room for the second (80% + 6%), not with the first's 6% beside it.
      expect((await readTask(first.id)).state).toBe("in-progress");
      expect(answer.queued?.reasons).toEqual([
        expect.stringMatching(CASCADE_CAP),
        expect.stringMatching(/^No Stand-in Engine has room either: Personal: .+\.$/),
      ]);
      expect(answer.queued?.reasons[0]).toContain("95% used, 0% expected of the Tasks started");
    });

    it("starts a Task queued for its caps anyway past them, on the cascade's engine, once asked", async () => {
      await windowRead(95, 3 * HOUR);
      await windowRead(88, 3 * HOUR, PERSONAL.id);
      const task = await sixPercentTask();
      await requestStart(task.id);

      expect((await startCheck(task.id)).pastUsageCaps).toEqual({
        passes: [
          expect.stringContaining(
            `${FIRST_CLAUDE_CODE_ENGINE.name}: 5-hour window cap (90%) · resets`,
          ),
        ],
        engines: [{ name: FIRST_CLAUDE_CODE_ENGINE.name, standingInFor: null }],
        refusals: [],
      });
      const answer = startAnswerSchema.parse(
        await (await requestStart(task.id, { onUsageCaps: "start-anyway" })).json(),
      );

      expect(answer.queued).toBeNull();
      expect(answer.task.state).toBe("in-progress");
      expect(answer.task.engineStandIns).toEqual([]);
      expect(await reasonsOf(task.id)).toBeUndefined();
    });
  });
});

describe("Daily caps", () => {
  const ownIds: string[] = [];

  beforeEach(() => {
    // Midday on the service's clock, so midnight is never within the hour of a Start here.
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = new Date();
    vi.setSystemTime(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12));
  });

  afterEach(async () => {
    for (const id of ownIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
    vi.useRealTimers();
  });

  async function ownTask(estimatedTokens: number): Promise<Task> {
    const task = await estimatedTask(estimatedTokens);
    ownIds.push(task.id);
    return task;
  }

  it("holds a Start that today's use, the rest of the Tasks in progress and its estimate pass", async () => {
    await dailyCaps({ dailyTokens: 200_000 });
    usedToday(100_000);
    const first = await ownTask(60_000);
    const second = await ownTask(60_000);

    await requestStart(first.id);
    work.app
      .get(TaskTokensForTests)
      .stageTokens.set(first.id, [{ engineId: "claude-code", tokens: 19_000 }]);
    const answer = startAnswerSchema.parse(await (await requestStart(second.id)).json());

    expect((await readTask(first.id)).state).toBe("in-progress");
    expect(answer.queued?.reasons).toEqual([
      expect.stringMatching(
        /^The Claude Code engine's Daily cap of 200,000 tokens would be passed: 100,000 tokens used today, [\d,]+ tokens left of the estimates of the Tasks in progress and 60,000 tokens of this Task\. It resets \{at:[^}]+\}\.$/,
      ),
    ]);
  });
});
