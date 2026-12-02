import { describe, expect, it } from "vitest";
import {
  branchPublicationTitle,
  createBranchPublicationTask,
  isOpenBranchPublication,
  publishingTheBranchOf,
  sourceRefusalsOfWork,
  stagesTheTaskRuns,
  type BranchPublication,
} from "./branch-publication.js";
import { TaskCreated } from "./task-events.js";
import { TITLE_LENGTH } from "./title.js";
import { ANN_LEE, aTask } from "./work.fixtures.js";

const createdAt = new Date("2026-12-02T10:00:00.000Z");
const PUBLICATION: BranchPublication = {
  projectId: "billing",
  sourceBranch: "feature/export",
  targetBranch: "main",
  choices: { action: "merge", commits: "squash", skippedStageKeys: ["tests"] },
  pipelineId: "publish-a-branch",
  skippedStageNames: ["Tests"],
  commitMessage: "  Export usage as CSV\n\nAdds the export.  ",
};

describe("createBranchPublicationTask", () => {
  const { task, event, stateChange } = createBranchPublicationTask(
    "task-9",
    PUBLICATION,
    { order: "a0", createdBy: ANN_LEE },
    createdAt,
  );

  it("is a Ready Chore on the Pipeline for publishing a branch, working on the source branch", () => {
    expect(task).toMatchObject({
      id: "task-9",
      title: "Merge `feature/export` into `main`",
      projectId: "billing",
      kind: "chore",
      state: "ready",
      pipelineId: "publish-a-branch",
      madeFor: "publish-branch",
      sourceBranch: "feature/export",
      targetBranch: "main",
      publishBranch: { action: "merge", commits: "squash", skippedStageKeys: ["tests"] },
      planConfirmed: true,
      definitionOfDoneConfirmed: true,
      initiativeId: undefined,
      commitMessage: "Export usage as CSV\n\nAdds the export.",
    });
    expect(event).toBeInstanceOf(TaskCreated);
    expect(stateChange).toMatchObject({ from: undefined, to: "ready", by: ANN_LEE });
  });

  it("records the choices and the unticked Stages in its Plan", () => {
    expect(task.plan).toContain("Chosen: Merge, Squash into one commit.");
    expect(task.plan).toContain("Left unticked, so they end Skipped: Tests.");
    expect(task.definitionOfDone[0]).toBe("feature/export is merged into main as one commit.");
  });

  it("keeps the Task's default commit message when the commits are kept", () => {
    const kept = createBranchPublicationTask(
      "task-10",
      {
        ...PUBLICATION,
        choices: { action: "open-pull-request", commits: "keep", skippedStageKeys: [] },
        skippedStageNames: [],
        commitMessage: undefined,
      },
      { order: "a0", createdBy: ANN_LEE },
      createdAt,
    ).task;

    expect(kept.title).toBe("Open pull request: `feature/export` → `main`");
    expect(kept.commitMessage).toBe("");
    expect(kept.plan).toContain("Every Stage runs.");
  });
});

describe("branchPublicationTitle", () => {
  it("cuts both branches to keep within a title's length", () => {
    const title = branchPublicationTitle(
      "feature/".padEnd(150, "x"),
      "release/".padEnd(90, "y"),
      "merge",
    );

    expect(title.length).toBeLessThanOrEqual(TITLE_LENGTH);
    expect(title).toMatch(/^Merge `feature\/x+…` into `release\/y+…`$/);
  });
});

describe("isOpenBranchPublication", () => {
  it("is a Publish a branch Task neither Done nor Dropped", () => {
    expect(isOpenBranchPublication(aTask({ madeFor: "publish-branch", state: "paused" }))).toBe(
      true,
    );
    expect(isOpenBranchPublication(aTask({ madeFor: "publish-branch", state: "done" }))).toBe(
      false,
    );
    expect(isOpenBranchPublication(aTask({ madeFor: undefined, state: "ready" }))).toBe(false);
  });
});

describe("stagesTheTaskRuns", () => {
  it("leaves out the Stages left unticked when it was made", () => {
    const stages = [{ key: "tests" }, { key: "review" }, { key: "publish" }];

    expect(
      stagesTheTaskRuns(
        { publishBranch: { action: "merge", commits: "keep", skippedStageKeys: ["tests"] } },
        stages,
      ),
    ).toEqual([{ key: "review" }, { key: "publish" }]);
    expect(stagesTheTaskRuns({ publishBranch: undefined }, stages)).toEqual(stages);
  });
});

describe("sourceRefusalsOfWork", () => {
  it("refuses a branch a started Task works on, a Ready Task's own branch and one already published", () => {
    const running = aTask({ id: "t-1", title: "Export usage", state: "waiting-on-you" });
    const ready = aTask({ id: "t-2", title: "Import usage", state: "ready" });
    const publishing = aTask({
      id: "t-3",
      title: "Merge release into main",
      state: "paused",
      madeFor: "publish-branch",
      sourceBranch: "release",
    });
    const tasks = [
      { task: running, workingBranch: "office/t-1" },
      { task: ready, workingBranch: "office/t-2" },
      { task: publishing, workingBranch: "release" },
    ];

    expect(sourceRefusalsOfWork("office/t-1", tasks)).toEqual([
      "Export usage is Waiting on you on office/t-1: two writers would move one branch.",
    ]);
    expect(sourceRefusalsOfWork("office/t-2", tasks)).toEqual([
      "office/t-2 is the branch of the Ready Task Import usage, which its own Pipeline is about to work on and publish.",
    ]);
    expect(sourceRefusalsOfWork("release", tasks)).toEqual([
      "Merge release into main is already publishing release.",
    ]);
    expect(sourceRefusalsOfWork("feature/export", tasks)).toEqual([]);
  });
});

describe("publishingTheBranchOf", () => {
  it("names the open Publish a branch Task publishing the Task's own branch", () => {
    const publishing = aTask({
      title: "Merge office/t-1 into main",
      madeFor: "publish-branch",
      state: "in-progress",
      sourceBranch: "office/t-1",
    });
    const done = { ...publishing, state: "done" as const };

    expect(publishingTheBranchOf("t-1", [publishing])).toEqual({
      title: "Merge office/t-1 into main",
    });
    expect(publishingTheBranchOf("t-1", [done])).toBeUndefined();
    expect(publishingTheBranchOf("t-2", [publishing])).toBeUndefined();
  });
});
