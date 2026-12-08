import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  startPipelinesApplication,
  type PipelinesApplication,
} from "../pipelines-application.fixtures.js";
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

  it("leaves an ended Task alone once its worktree is gone", async () => {
    pipelines = await startPipelinesApplication();
    aTaskIn("done");

    await pipelines.app.get(EndedTaskWorktrees).sweep();

    expect(pipelines.git.removedWorktrees).toEqual([]);
  });
});
