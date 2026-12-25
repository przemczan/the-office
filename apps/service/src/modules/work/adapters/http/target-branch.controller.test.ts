import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { targetBranchChoicesSchema, taskSchema, workRefusalSchema } from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ProjectWorktreesForTests } from "../../ports/work-ports.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  webEventsOf,
  type WorkApplication,
} from "../../work-application.fixtures.js";
import { tasksHttp } from "../../tasks.controller.fixtures.js";
import { ownProjectsQueue } from "../postgres/postgres-queue-repository.fixtures.js";

let officeData: string;
let work: WorkApplication;
let projectId: string;

const { create, readTask } = tasksHttp(() => ({ work, projectId }));

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-target-branch-"));
});

afterAll(async () => {
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(async () => {
  projectId = `project-${randomUUID()}`;
  work = await startWorkApplication(officeData, [ownProjectsQueue(() => [projectId])]);
  work.app.get(ProjectWorktreesForTests).choices = {
    baseBranch: "main",
    branches: [
      { name: "main", localOnly: false },
      { name: "release/2", localOnly: false },
      { name: "wip", localOnly: true },
      { name: "office/someone", localOnly: false },
      { name: "initiative/other-0000", localOnly: false },
    ],
    fetchProblem: undefined,
  };
});

afterEach(async () => {
  await work.app.close();
});

const pick = (taskId: string, branch: string) =>
  sendJson(work, "PUT", `/tasks/${taskId}/target-branch`, { branch });

describe("a Task's Target branch", () => {
  it("is the base branch until one is picked, and lists the branches to pick without The Office's own", async () => {
    const task = await create();

    expect(task.targetBranch).toBeNull();
    const response = await sendJson(work, "GET", `/tasks/${task.id}/target-branches`);
    expect(targetBranchChoicesSchema.parse(await response.json())).toEqual({
      baseBranch: "main",
      lockedByInitiative: false,
      branches: [
        { name: "main", localOnly: false, isInitiativeBranch: false },
        { name: "release/2", localOnly: false, isInitiativeBranch: false },
        { name: "wip", localOnly: true, isInitiativeBranch: false },
      ],
      fetchProblem: null,
    });
  });

  it("lists what is known here, and fetches the remote only when asked to", async () => {
    const task = await create();
    const worktrees = work.app.get(ProjectWorktreesForTests);
    worktrees.fetchedChoices = {
      baseBranch: "main",
      branches: [{ name: "just-pushed", localOnly: false }],
      fetchProblem: "The remote didn't answer.",
    };
    const listed = async (query: string) =>
      targetBranchChoicesSchema.parse(
        await (await sendJson(work, "GET", `/tasks/${task.id}/target-branches${query}`)).json(),
      );

    expect((await listed("")).branches.map(({ name }) => name)).toEqual([
      "main",
      "release/2",
      "wip",
    ]);
    expect(worktrees.choicesFetches).toEqual([false]);
    expect(await listed("?fetch=1")).toMatchObject({
      branches: [{ name: "just-pushed" }],
      fetchProblem: "The remote didn't answer.",
    });
    expect(worktrees.choicesFetches).toEqual([false, true]);
  });

  it("is picked until the Task starts, and announced", async () => {
    const task = await create();
    work.published.length = 0;

    const response = await pick(task.id, "release/2");

    expect(taskSchema.parse(await response.json()).targetBranch).toBe("release/2");
    expect(webEventsOf(work)).toEqual([{ type: "task.target-branch-changed", taskId: task.id }]);
    expect((await readTask(task.id)).targetBranch).toBe("release/2");
  });

  it("goes back to the rules' own when the base branch is picked", async () => {
    const task = await create();
    await pick(task.id, "release/2");

    const response = await pick(task.id, "main");

    expect(taskSchema.parse(await response.json()).targetBranch).toBeNull();
  });

  it("refuses The Office's own branches, another Initiative's and a branch the Project lacks", async () => {
    const task = await create();

    for (const branch of ["office/someone", "initiative/other-0000", "nowhere"]) {
      const response = await pick(task.id, branch);
      expect(response.status).toBe(422);
    }
    expect((await readTask(task.id)).targetBranch).toBeNull();
  });

  it("rebuilds the Task's branch when it has a worktree, and keeps the old one when that is refused", async () => {
    const task = await create();
    const worktrees = work.app.get(ProjectWorktreesForTests);
    await worktrees.open(task.projectId, task.id);

    expect((await pick(task.id, "release/2")).status).toBe(200);
    expect(worktrees.rebuilt).toEqual([
      `${task.projectId}/${task.id}:refs/office/target-branch-changed/${task.id}`,
    ]);

    worktrees.rebuildRefusal = "The worktree has changes not committed.";
    const refused = await pick(task.id, "wip");

    expect(refused.status).toBe(422);
    expect(workRefusalSchema.parse(await refused.json()).reasons).toEqual([
      "The worktree has changes not committed.",
    ]);
    expect((await readTask(task.id)).targetBranch).toBe("release/2");
  });

  it("is refused once the Task has started", async () => {
    const task = await create();
    await sendJson(work, "POST", `/tasks/${task.id}/drop`);

    const response = await pick(task.id, "release/2");

    expect(response.status).toBe(422);
  });
});
