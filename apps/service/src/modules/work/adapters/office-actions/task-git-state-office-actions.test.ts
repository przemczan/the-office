import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DISCARD_TASK_CHANGES_ACTION,
  gitStateOperationSchema,
  RELEASE_WORKTREE_ACTION,
  workRefusalSchema,
} from "@the-office/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { ProjectGitStateOperations } from "../../ports/project-git-state-operations.js";
import { ProjectGitStates } from "../../ports/project-git-states.js";
import {
  ProjectGitStateOperationsForTests,
  ProjectGitStatesForTests,
} from "../../ports/work-ports.fixtures.js";
import { tasksHttp } from "../../tasks.controller.fixtures.js";
import { ownProjectsQueue } from "../postgres/postgres-queue-repository.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../../work-application.fixtures.js";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const WHY = "Publish a branch needs office/x free.";

describe("release_worktree and discard_task_changes", () => {
  let officeData: string;
  let work: WorkApplication;
  let projectId: string;
  const { create } = tasksHttp(() => ({ work, projectId }));

  beforeAll(async () => {
    officeData = await mkdtemp(join(tmpdir(), "office-task-git-state-actions-"));
  });

  afterAll(async () => {
    await rm(officeData, { recursive: true, force: true });
  });

  beforeEach(async () => {
    projectId = `project-${randomUUID()}`;
    work = await startWorkApplication(officeData, [
      ownProjectsQueue(() => [projectId]),
      tasksHttp(() => ({ work, projectId })).ownProjectTasks(),
    ]);
  });

  afterEach(async () => {
    await work.app.close();
  });

  const operations = () =>
    work.app.get(ProjectGitStateOperations) as ProjectGitStateOperationsForTests;
  const states = () => work.app.get(ProjectGitStates) as ProjectGitStatesForTests;

  function toolOf(name: string): OfficeTool & { authority: NonNullable<OfficeTool["authority"]> } {
    const [tool] = work.app.get(OfficeToolRegistry).named([name], RUN_EVERY_CALL);
    if (tool?.authority === undefined) throw new Error(`${name} has no authority.`);
    return tool as OfficeTool & { authority: NonNullable<OfficeTool["authority"]> };
  }

  /** The Task's worktree as `read_git_state` would read it. */
  function withWorktree(task: { readonly id: string; readonly projectId: string }): void {
    states().worktreeLines.set(`${task.projectId}/${task.id}`, {
      folder: `/office/worktrees/${task.id}`,
      head: { commit: HEAD, branch: `office/${task.id}` },
      uncommittedCount: 0,
    });
  }

  describe("the routes", () => {
    it("releases through POST /tasks/:taskId/worktree/release, answering the record as the user's", async () => {
      const task = await create();

      const response = await sendJson(work, "POST", `/tasks/${task.id}/worktree/release`, {
        expectedHead: HEAD,
        why: WHY,
      });

      expect(response.status).toBe(200);
      const record = gitStateOperationSchema.parse(await response.json());
      expect(record).toMatchObject({
        id: "operation-1",
        taskId: task.id,
        projectId,
        operation: "release-worktree",
        why: WHY,
        madeBy: { kind: "user", userId: expect.any(String) },
        askedBy: null,
        allowedBy: null,
        before: { head: HEAD, branch: `office/${task.id}` },
        outcome: "done",
      });
    });

    it("discards through POST /tasks/:taskId/worktree/discard, with the paths on the record", async () => {
      const task = await create();

      const response = await sendJson(work, "POST", `/tasks/${task.id}/worktree/discard`, {
        expectedHead: HEAD,
        paths: ["notes.txt", "src/new.ts"],
        why: WHY,
      });

      expect(response.status).toBe(200);
      expect(gitStateOperationSchema.parse(await response.json())).toMatchObject({
        operation: "discard-task-changes",
        before: { head: HEAD, paths: ["notes.txt", "src/new.ts"] },
        after: { paths: ["notes.txt", "src/new.ts"] },
        outcome: "done",
      });
    });

    it("answers a failed discard 200 with the record, failed in git's words", async () => {
      const task = await create();
      operations().discardAnswers.set(task.id, {
        outcome: "failed",
        operationId: "operation-1",
        detail: "fatal: unable to unlink notes.txt",
      });

      const response = await sendJson(work, "POST", `/tasks/${task.id}/worktree/discard`, {
        expectedHead: HEAD,
        paths: ["notes.txt"],
        why: WHY,
      });

      expect(response.status).toBe(200);
      expect(gitStateOperationSchema.parse(await response.json())).toMatchObject({
        outcome: "failed",
        detail: "fatal: unable to unlink notes.txt",
        after: null,
      });
    });

    it("refuses 422 with every reason, recording nothing", async () => {
      const task = await create();
      operations().releaseRefusals.set(task.id, ["The worktree has changes nobody committed."]);

      const response = await sendJson(work, "POST", `/tasks/${task.id}/worktree/release`, {
        expectedHead: HEAD,
        why: WHY,
      });

      expect(response.status).toBe(422);
      expect(workRefusalSchema.parse(await response.json()).reasons).toEqual([
        "The worktree has changes nobody committed.",
      ]);
      expect(operations().records).toEqual([]);
    });

    it("answers 404 for a Task that doesn't exist", async () => {
      const response = await sendJson(work, "POST", `/tasks/${randomUUID()}/worktree/release`, {
        expectedHead: HEAD,
        why: WHY,
      });

      expect(response.status).toBe(404);
    });

    it("answers 400 for a HEAD that isn't a full commit, or no paths", async () => {
      const task = await create();

      const short = await sendJson(work, "POST", `/tasks/${task.id}/worktree/release`, {
        expectedHead: "abc123",
        why: WHY,
      });
      const none = await sendJson(work, "POST", `/tasks/${task.id}/worktree/discard`, {
        expectedHead: HEAD,
        paths: [],
        why: WHY,
      });

      expect(short.status).toBe(400);
      expect(none.status).toBe(400);
    });
  });

  describe("the tools", () => {
    it("tell the Agent to read first, and that they never delete a branch or push", () => {
      for (const action of [RELEASE_WORKTREE_ACTION, DISCARD_TASK_CHANGES_ACTION]) {
        expect(toolOf(action.name).description).toContain("read_git_state");
        expect(toolOf(action.name).description).toContain(
          "It never deletes a branch and never pushes.",
        );
      }
      expect(toolOf(RELEASE_WORKTREE_ACTION.name).authority.group).toBe("branchesAndWorktrees");
      expect(toolOf(DISCARD_TASK_CHANGES_ACTION.name).authority.group).toBe(
        "discardUncommittedChanges",
      );
    });

    it("are refused by their check before a call is held, and judged afresh on the repeat", async () => {
      const task = await create();
      const { authority } = toolOf(RELEASE_WORKTREE_ACTION.name);
      const input = { taskId: task.id, expectedHead: HEAD, why: WHY };
      operations().releaseRefusals.set(task.id, ["The HEAD changed since it was read."]);

      expect(await authority.check?.(input, anOfficeToolCall("s-1"))).toBe(
        "The HEAD changed since it was read.",
      );
      operations().releaseRefusals.delete(task.id);
      expect(await authority.check?.(input, anOfficeToolCall("s-1"))).toBeUndefined();
      operations().releaseRefusals.set(task.id, ["A turn runs in a Thread on the Task."]);
      // The repeat after Allow once asks the check again, which refuses with the state of its time.
      expect(await authority.check?.(input, anOfficeToolCall("s-1"))).toBe(
        "A turn runs in a Thread on the Task.",
      );
      expect(operations().records).toEqual([]);
    });

    it("refuse an unknown Task in the check's words", async () => {
      const { authority } = toolOf(DISCARD_TASK_CHANGES_ACTION.name);

      expect(
        await authority.check?.(
          { taskId: randomUUID(), expectedHead: HEAD, paths: ["a"], why: WHY },
          anOfficeToolCall("s-1"),
        ),
      ).toMatch(/Task .* doesn't exist|not found|no Task/i);
    });

    it("list a release's folder, branch and why on the approval card", async () => {
      const task = await create();
      withWorktree(task);

      expect(
        await toolOf(RELEASE_WORKTREE_ACTION.name).authority.approvalLines?.(
          { taskId: task.id, expectedHead: HEAD, why: WHY },
          anOfficeToolCall("s-1"),
        ),
      ).toEqual([
        `Folder: /office/worktrees/${task.id}`,
        `office/${task.id} stays at 0123456789ab`,
        "Ignored files, such as dependencies and screenshots, go with the folder",
        `Why: ${WHY}`,
      ]);
    });

    it("list a discard's paths, folded after 20 with how many more", async () => {
      const task = await create({ title: "Fix the login form" });
      withWorktree(task);
      const paths = Array.from({ length: 23 }, (_, at) => `src/file-${at + 1}.ts`);

      const lines = await toolOf(DISCARD_TASK_CHANGES_ACTION.name).authority.approvalLines?.(
        { taskId: task.id, expectedHead: HEAD, paths, why: WHY },
        anOfficeToolCall("s-1"),
      );

      expect(lines).toEqual([
        "Discard the uncommitted changes in Fix the login form's worktree",
        `Folder: /office/worktrees/${task.id}`,
        "Stays at 0123456789ab",
        ...paths.slice(0, 20),
        "and 3 more (every path is in the call below)",
        "Ignored files, such as dependencies, stay",
        `Why: ${WHY}`,
      ]);
    });

    it("answer what changed with the operation's id, recorded as the person from their Thread", async () => {
      const task = await create();
      const tool = toolOf(RELEASE_WORKTREE_ACTION.name);

      const answer = await tool.run(
        { taskId: task.id, expectedHead: HEAD, why: WHY },
        { ...anOfficeToolCall("s-1"), allowedByConsultant: "reviewer" },
      );

      expect(answer).toEqual({
        isError: false,
        text: `Released the worktree /worktrees/${task.id}: office/${task.id} stays at 0123456789ab, and the next Planning or Start makes the worktree again (operation operation-1).`,
      });
      expect(operations().records[0]?.start.author).toEqual({
        madeBy: { kind: "person", roleKey: "planner", threadId: "thread-of-s-1" },
        allowedBy: "reviewer",
      });
    });

    it("answer a failed discard in git's words", async () => {
      const task = await create();
      operations().discardAnswers.set(task.id, {
        outcome: "failed",
        operationId: "operation-1",
        detail: "fatal: unable to unlink notes.txt",
      });

      const answer = await toolOf(DISCARD_TASK_CHANGES_ACTION.name).run(
        { taskId: task.id, expectedHead: HEAD, paths: ["notes.txt"], why: WHY },
        anOfficeToolCall("s-1"),
      );

      expect(answer.text).toBe(
        "It failed, in git's words (operation operation-1): fatal: unable to unlink notes.txt",
      );
    });
  });
});
