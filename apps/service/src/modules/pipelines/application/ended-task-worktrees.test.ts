import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  startPipelinesApplication,
  type PipelinesApplication,
} from "../pipelines-application.fixtures.js";
import { TaskWorktreeReleases, WorktreeReleaseRefused } from "../../work/index.js";
import { EndedTaskWorktrees } from "./ended-task-worktrees.js";

// A dropped Task's merge given back before its worktree goes: conflict-resolution-stages.full.test.ts.

const PIPELINE = "default";

let pipelines: PipelinesApplication;

afterEach(async () => {
  await pipelines.app.close();
});

function aTaskIn(state: string): string {
  const taskId = randomUUID();
  pipelines.tasks.put(taskId, { state, pipelineId: PIPELINE });
  return taskId;
}

describe("A Task that ends", () => {
  it("loses its worktree as it reaches Done", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("in-progress");

    await pipelines.tasks.changeState(taskId, "done");

    expect(pipelines.git.removedWorktrees).toEqual([taskId]);
  });

  it("loses its worktree as it is Dropped", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("in-progress");

    await pipelines.tasks.drop(taskId, { kind: "user", user: null });

    expect(pipelines.git.removedWorktrees).toEqual([taskId]);
  });

  it("only logs a removal that fails, its worktree staying for the next sweep", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("in-progress");
    pipelines.git.removalFailure = "The folder is busy.";

    await pipelines.tasks.changeState(taskId, "done");

    expect(pipelines.git.removedWorktrees).toEqual([]);
    expect(pipelines.git.releasedByOperation).toEqual([]);
  });

  it("removes nothing when its worktree is already gone, as after its Publish", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("in-progress");
    pipelines.git.withoutWorktree.add(taskId);

    await pipelines.tasks.changeState(taskId, "done");

    expect(pipelines.git.removedWorktrees).toEqual([]);
  });
});

describe("The sweep as The Office starts", () => {
  it("removes the worktrees Done and Dropped Tasks left, and keeps an open Task's", async () => {
    pipelines = await startPipelinesApplication();
    const done = aTaskIn("done");
    const dropped = aTaskIn("dropped");
    const open = aTaskIn("in-progress");
    pipelines.git.worktreesLeft.set("test-project", [done, dropped, open]);

    await pipelines.app.get(EndedTaskWorktrees).sweep();

    expect(pipelines.git.removedWorktrees).toEqual([done, dropped]);
  });

  it("only logs a removal that fails, and goes on to the next Task", async () => {
    pipelines = await startPipelinesApplication();
    const done = aTaskIn("done");
    const dropped = aTaskIn("dropped");
    pipelines.git.worktreesLeft.set("test-project", [done, dropped]);
    pipelines.git.removalFailure = "The folder is busy.";

    await pipelines.app.get(EndedTaskWorktrees).sweep();

    expect(pipelines.git.removedWorktrees).toEqual([]);
  });

  it("leaves an ended Task alone once its worktree is gone", async () => {
    pipelines = await startPipelinesApplication();
    aTaskIn("done");

    await pipelines.app.get(EndedTaskWorktrees).sweep();

    expect(pipelines.git.removedWorktrees).toEqual([]);
  });
});

describe("release_worktree's release, as Work's TaskWorktreeReleases asks for it", () => {
  const REQUEST = { recordId: "operation-1", expectedHead: "abc123" };

  it("ends idle sessions, then releases through the git-state operation with its row", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("ready");
    const calls: string[] = [];
    pipelines.threadSessions.observe = () => void calls.push("sessions");

    const released = await pipelines.app
      .get(TaskWorktreeReleases)
      .registered.release(taskId, REQUEST);

    expect(calls).toEqual(["sessions"]);
    expect(pipelines.git.releasedByOperation).toEqual([{ taskId, recordId: "operation-1" }]);
    expect(pipelines.git.removedWorktrees).toEqual([taskId]);
    expect(released).toMatchObject({ operationId: "operation-1", after: { head: "abc123" } });
  });

  it("throws Projects' late refusal with its words, where the end of a Task only logs", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("ready");
    pipelines.git.releaseAnswers.set(taskId, {
      outcome: "refused",
      reasons: ["The worktree has uncommitted changes: discard them first."],
    });

    const refused = pipelines.app.get(EndedTaskWorktrees).releaseNow(taskId, REQUEST);

    await expect(refused).rejects.toBeInstanceOf(WorktreeReleaseRefused);
    await expect(refused).rejects.toThrow("discard them first");
  });

  it("throws git's words when the release fails", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("done");
    pipelines.git.releaseAnswers.set(taskId, {
      outcome: "failed",
      operationId: "operation-1",
      detail: "fatal: cannot remove the worktree",
    });

    await expect(pipelines.app.get(EndedTaskWorktrees).releaseNow(taskId, REQUEST)).rejects.toThrow(
      "fatal: cannot remove the worktree",
    );
  });

  it("throws a failed removal at the end of a Task when asked now, without a row", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = aTaskIn("done");
    pipelines.git.removalFailure = "The folder is busy.";

    await expect(pipelines.app.get(EndedTaskWorktrees).releaseNow(taskId)).rejects.toThrow(
      "The folder is busy.",
    );
    expect(pipelines.git.releasedByOperation).toEqual([]);
  });
});
