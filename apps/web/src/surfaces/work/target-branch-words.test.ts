import { describe, expect, it } from "vitest";
import { targetBranchWords } from "./target-branch-words.ts";

describe("targetBranchWords.autoModeMerge", () => {
  const byPullRequest = { publishingMode: "push-and-pull-request" } as const;
  const aTask = { autoMode: true, targetBranch: null, projectId: "project" } as const;
  const anInitiativeWithABranch = {
    pipelines: [{ projectId: "project", pipelineId: "pipeline" }],
    branches: [
      { projectId: "project", branch: "initiative/auto", madeAt: "2026-11-21T10:00:00.000Z" },
    ],
  };

  it("says Publish merges, with no pull request, for a Task in Auto mode in a pull request Project", () => {
    expect(targetBranchWords.autoModeMerge(aTask, undefined, byPullRequest, "main")).toBe(
      "Auto mode: Publish merges into main, with no pull request",
    );
  });

  it("says nothing outside Auto mode or in a Project that merges anyway", () => {
    expect(
      targetBranchWords.autoModeMerge(
        { ...aTask, autoMode: false },
        undefined,
        byPullRequest,
        "main",
      ),
    ).toBe(undefined);
    expect(
      targetBranchWords.autoModeMerge(aTask, undefined, { publishingMode: "merge" }, "main"),
    ).toBe(undefined);
  });

  it("says nothing for a Task landing on its Initiative's branch, which merges anyway", () => {
    expect(
      targetBranchWords.autoModeMerge(
        aTask,
        anInitiativeWithABranch,
        byPullRequest,
        "initiative/auto",
      ),
    ).toBe(undefined);
  });
});
