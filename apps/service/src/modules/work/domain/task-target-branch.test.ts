import { describe, expect, it } from "vitest";
import { addToInitiative } from "./initiative-membership.js";
import { TaskDependencyAdded, TaskTargetBranchChanged } from "./task-events.js";
import { TaskRefused } from "./task-refused.js";
import { changeTargetBranch, pickableBranches, targetBranchOf } from "./task-target-branch.js";
import { ANN_LEE, anInitiative, aTask } from "./work.fixtures.js";

const madeAt = new Date("2026-11-12T08:00:00.000Z");
const active = anInitiative({
  id: "sync",
  state: "active",
  shortName: "usage-exports",
  pipelines: [{ projectId: "firmware", pipelineId: "full" }],
  branches: [{ projectId: "firmware", madeAt }],
});
const schema = aTask({ id: "schema", projectId: "firmware", state: "ready", initiativeId: "sync" });
const publishing = aTask({
  id: "publish",
  projectId: "firmware",
  madeFor: "publishing",
  initiativeId: "sync",
  state: "ready",
});

describe("a Task joining an Initiative on a Target branch", () => {
  it("leaves the Publishing Task with no dependency on it", () => {
    const onRelease = aTask({ id: "schema", projectId: "firmware", targetBranch: "release/2" });
    const joining = addToInitiative(
      active,
      onRelease,
      [onRelease, publishing],
      { worktreeExists: false, baseBranch: "main" },
      ANN_LEE,
    );

    expect(joining?.task.task).toMatchObject({ initiativeId: "sync", targetBranch: "release/2" });
    expect(joining?.publishing).toBeUndefined();
  });
});

describe("changeTargetBranch", () => {
  const onRelease = { ...schema, targetBranch: "release/2" };

  it("makes the Publishing Task wait for the Task once it is back on the Initiative's branch", () => {
    const change = changeTargetBranch(onRelease, active, undefined, [onRelease, publishing]);

    expect(change?.task.task.targetBranch).toBeUndefined();
    expect(change?.task.event).toBeInstanceOf(TaskTargetBranchChanged);
    expect(change?.publishing?.task.blockedBy).toEqual(["schema"]);
    expect(change?.publishing?.event).toBeInstanceOf(TaskDependencyAdded);
  });

  it("keeps the Publishing Task free while the Task moves between chosen branches", () => {
    const change = changeTargetBranch(onRelease, active, "wip", [onRelease, publishing]);

    expect(change?.task.task.targetBranch).toBe("wip");
    expect(change?.publishing).toBeUndefined();
  });

  it("changes nothing when the Target branch is the one it has", () => {
    expect(changeTargetBranch(onRelease, active, "release/2", [onRelease])).toBeUndefined();
  });

  it("refuses while the Initiative decides the Target branch", () => {
    expect(() => changeTargetBranch(schema, active, "release/2", [schema])).toThrow(TaskRefused);
  });
});

describe("targetBranchOf", () => {
  it("is the rules' own for the Initiative's branch, and for the base branch outside an Initiative", () => {
    expect(targetBranchOf("initiative/usage-exports", schema, active, "main")).toBeUndefined();
    expect(targetBranchOf("main", { projectId: "other" }, undefined, "main")).toBeUndefined();
    expect(targetBranchOf("main", schema, active, "main")).toBe("main");
  });
});

describe("pickableBranches", () => {
  const remote = [
    { name: "main", localOnly: false },
    { name: "wip", localOnly: true },
    { name: "release/2", localOnly: false },
    { name: "office/someone", localOnly: false },
    { name: "office/local", localOnly: true },
    { name: "initiative/other-0000", localOnly: false },
    { name: "initiative/usage-exports", localOnly: false },
  ];

  it("keeps the base branch, local-only branches marked, without The Office's own and other Initiatives'", () => {
    expect(pickableBranches(remote, { projectId: "firmware" }, undefined)).toEqual([
      { name: "main", localOnly: false, isInitiativeBranch: false },
      { name: "wip", localOnly: true, isInitiativeBranch: false },
      { name: "release/2", localOnly: false, isInitiativeBranch: false },
    ]);
  });

  it("adds the Task's own Initiative's branch, flagged", () => {
    const names = pickableBranches(remote, schema, active);

    expect(names.map(({ name }) => name)).toEqual([
      "main",
      "wip",
      "release/2",
      "initiative/usage-exports",
    ]);
    expect(names.filter(({ isInitiativeBranch }) => isInitiativeBranch)).toEqual([
      { name: "initiative/usage-exports", localOnly: false, isInitiativeBranch: true },
    ]);
  });
});
