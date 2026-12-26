import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  initiativeGitStateSchema,
  initiativeSchema,
  projectGitStateSchema,
  taskGitStateSchema,
  taskSchema,
  type Initiative,
  type Task,
} from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { aProjectId, initiativesHttp } from "../../initiatives.controller.fixtures.js";
import {
  aBranchStateForTests,
  ProjectGitStatesForTests,
  TaskStageRunsNowForTests,
  UNKNOWN_PROJECT,
} from "../../ports/work-ports.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../../work-application.fixtures.js";

const COMMIT = "a".repeat(40);

let officeData: string;
let work: WorkApplication;

const { capture, shape, addTask } = initiativesHttp(() => work);

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-git-state-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  work = await startWorkApplication(officeData);
});

afterEach(async () => {
  await work.app.close();
});

function gitStates(): ProjectGitStatesForTests {
  return work.app.get(ProjectGitStatesForTests);
}

function stageRuns(): TaskStageRunsNowForTests {
  return work.app.get(TaskStageRunsNowForTests);
}

async function aTask(projectId = aProjectId()): Promise<Task> {
  const response = await sendJson(work, "POST", "/tasks", {
    title: `Fix the login redirect ${randomUUID()}`,
    projectId,
    priority: "normal",
  });
  expect(response.status).toBe(201);
  return taskSchema.parse(await response.json());
}

async function anInitiative(): Promise<Initiative> {
  return shape(await capture());
}

async function readJson(path: string): Promise<unknown> {
  const response = await sendJson(work, "GET", path);
  expect(response.status).toBe(200);
  return response.json();
}

describe("GET /tasks/:id/git-state", () => {
  it("answers the Task's git state, its open Stage run and its Project, fetching when asked", async () => {
    const task = await aTask();
    stageRuns().unfinished.set(task.id, {
      id: "run-2",
      number: 2,
      stageName: "Implement",
      threadId: undefined,
      engineId: undefined,
    });
    gitStates().tasks.set(`${task.projectId}/${task.id}`, {
      lockHeld: true,
      fetchProblem: null,
      branch: aBranchStateForTests(`office/${task.id}`, { local: COMMIT }),
      worktree: {
        folder: `/worktrees/${task.id}`,
        head: { commit: COMMIT, branch: `office/${task.id}` },
        uncommitted: { paths: ["a.ts"], count: 1 },
      },
      keptRefs: [],
    });

    const state = taskGitStateSchema.parse(
      await readJson(`/tasks/${task.id}/git-state?fetch=true`),
    );

    expect(state).toEqual({
      task: {
        id: task.id,
        title: task.title,
        state: "backlog",
        stageRun: { number: 2, stageName: "Implement", running: false },
      },
      project: { id: task.projectId, name: `The ${task.projectId}` },
      lockHeld: true,
      fetchProblem: null,
      branch: aBranchStateForTests(`office/${task.id}`, { local: COMMIT }),
      worktree: {
        folder: `/worktrees/${task.id}`,
        head: { commit: COMMIT, branch: `office/${task.id}` },
        uncommitted: { paths: ["a.ts"], count: 1 },
      },
      keptRefs: [],
    });
    expect(gitStates().asked).toEqual([{ read: `task ${task.projectId}/${task.id}`, fetch: true }]);
    expect(stageRuns().asked).toEqual([[task.id]]);
  });

  it("reads without fetching unless asked", async () => {
    const task = await aTask();

    await readJson(`/tasks/${task.id}/git-state`);

    expect(gitStates().asked).toEqual([
      { read: `task ${task.projectId}/${task.id}`, fetch: false },
    ]);
  });

  it("answers 404 for an unknown Task, 400 for an id that isn't one", async () => {
    expect((await sendJson(work, "GET", `/tasks/${randomUUID()}/git-state`)).status).toBe(404);
    expect((await sendJson(work, "GET", "/tasks/nope/git-state")).status).toBe(400);
  });
});

describe("GET /initiatives/:id/git-state", () => {
  it("answers its branch where it has a Pipeline, the base branch read only for the lock elsewhere, and each Task's worktree in one line", async () => {
    const initiative = await anInitiative();
    const withPipeline = aProjectId();
    const without = aProjectId();
    const first = await addTask(initiative, withPipeline);
    const second = await addTask(initiative, without);
    const chosen = await sendJson(work, "PUT", `/initiatives/${initiative.id}/pipeline`, {
      projectId: withPipeline,
      pipelineId: "full",
    });
    const { shortName } = initiativeSchema.parse(await chosen.json());
    const branch = `initiative/${shortName}`;
    gitStates().branches.set(`${withPipeline}/${branch}`, {
      lockHeld: true,
      fetchProblem: null,
      branch: aBranchStateForTests(branch, { local: COMMIT }),
    });
    gitStates().branches.set(`${without}/main`, {
      lockHeld: false,
      fetchProblem: "fatal: unable to access",
      branch: aBranchStateForTests("main", { local: COMMIT }),
    });
    const line = {
      folder: "/worktrees/one",
      head: { commit: COMMIT, branch: null },
      uncommittedCount: 3,
    };
    gitStates().worktreeLines.set(`${withPipeline}/${first.id}`, line);
    stageRuns().unfinished.set(second.id, {
      id: "run-1",
      number: 1,
      stageName: "Plan",
      threadId: undefined,
      engineId: undefined,
    });

    const state = initiativeGitStateSchema.parse(
      await readJson(`/initiatives/${initiative.id}/git-state?fetch=true`),
    );

    expect(state).toEqual({
      initiative: { id: initiative.id, title: initiative.name, state: "shaping" },
      projects: [
        {
          project: { id: withPipeline, name: `The ${withPipeline}` },
          lockHeld: true,
          fetchProblem: null,
          branch: aBranchStateForTests(branch, { local: COMMIT }),
          tasks: [
            { id: first.id, title: first.title, state: "shaping", stageRun: null, worktree: line },
          ],
        },
        {
          project: { id: without, name: `The ${without}` },
          lockHeld: false,
          fetchProblem: "fatal: unable to access",
          branch: null,
          tasks: [
            {
              id: second.id,
              title: second.title,
              state: "shaping",
              stageRun: { number: 1, stageName: "Plan", running: false },
              worktree: null,
            },
          ],
        },
      ],
    });
    expect(gitStates().asked).toEqual(
      expect.arrayContaining([
        { read: `branch ${withPipeline}/${branch}`, fetch: true },
        { read: `branch ${without}/main`, fetch: true },
      ]),
    );
    expect(stageRuns().asked).toEqual([[first.id, second.id]]);
  });

  it("answers 404 for an unknown Initiative", async () => {
    expect((await sendJson(work, "GET", `/initiatives/${randomUUID()}/git-state`)).status).toBe(
      404,
    );
  });
});

describe("GET /projects/:id/git-state", () => {
  it("names each Task's worktree by its Task, and no other", async () => {
    const projectId = aProjectId();
    const task = await aTask(projectId);
    stageRuns().unfinished.set(task.id, {
      id: "run-5",
      number: 5,
      stageName: "Review",
      threadId: undefined,
      engineId: undefined,
    });
    const head = { commit: COMMIT, branch: null };
    gitStates().projects.set(projectId, {
      lockHeld: false,
      fetchProblem: null,
      baseBranch: aBranchStateForTests("main", { local: COMMIT }),
      ownCheckout: null,
      worktrees: [
        {
          place: { folder: "/worktrees/known", kind: "task-worktree", taskId: task.id },
          folder: "/worktrees/known",
          head,
          uncommittedCount: 0,
        },
        {
          place: { folder: "/worktrees/gone", kind: "task-worktree", taskId: randomUUID() },
          folder: "/worktrees/gone",
          head,
          uncommittedCount: 1,
        },
        {
          place: { folder: "/bases/shop", kind: "base-checkout", taskId: null },
          folder: "/bases/shop",
          head,
          uncommittedCount: 0,
        },
      ],
    });

    const state = projectGitStateSchema.parse(await readJson(`/projects/${projectId}/git-state`));

    expect(state.project).toEqual({ id: projectId, name: `The ${projectId}` });
    expect(state.worktrees.map(({ task: named }) => named)).toEqual([
      {
        id: task.id,
        title: task.title,
        state: "backlog",
        stageRun: { number: 5, stageName: "Review", running: false },
      },
      null,
      null,
    ]);
    expect(gitStates().asked).toEqual([{ read: `project ${projectId}`, fetch: false }]);
  });

  it("answers 404 for an unknown Project", async () => {
    expect((await sendJson(work, "GET", `/projects/${UNKNOWN_PROJECT}/git-state`)).status).toBe(
      404,
    );
  });
});

/** A `read_git_state` call from a session, as the tool answers it. */
async function call(input: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
  const [tool] = work.app.get(OfficeToolRegistry).named(["read_git_state"], RUN_EVERY_CALL);
  if (tool === undefined) throw new Error("read_git_state isn't registered.");
  const { text, isError } = await tool.run(input, anOfficeToolCall("a-session"));
  return { text, isError: isError ?? false };
}

describe("read_git_state", () => {
  it("refuses none or more than one id", async () => {
    const task = await aTask();
    const refusal = {
      text: "Give exactly one of taskId, initiativeId or projectId.",
      isError: true,
    };

    expect(await call({})).toEqual(refusal);
    expect(await call({ taskId: task.id, projectId: task.projectId })).toEqual(refusal);
  });

  it("answers a Task's state in words, and an unknown one's refusal", async () => {
    const task = await aTask();

    const answer = await call({ taskId: task.id, fetch: true });

    expect(answer.isError).toBe(false);
    expect(answer.text).toContain(`# Git state of Task "${task.title}" (${task.id})`);
    expect(gitStates().asked).toEqual([{ read: `task ${task.projectId}/${task.id}`, fetch: true }]);
    expect((await call({ projectId: UNKNOWN_PROJECT })).isError).toBe(true);
  });
});
