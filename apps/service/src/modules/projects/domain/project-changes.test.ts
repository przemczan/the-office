import { describe, expect, it } from "vitest";
import {
  changeAndroidVersion,
  changePipelineForPublishingABranch,
  changeProjectLimit,
  changePublishingLine,
} from "./project-changes.js";
import {
  ProjectAfterPublishingCommandChanged,
  ProjectAndroidVersionChanged,
  ProjectBeforePublishingCommandChanged,
  ProjectLimitChanged,
  ProjectPipelineForPublishingABranchChanged,
} from "./project-events.js";
import { PROJECT_LIMIT_MAX } from "./project.js";
import { aProject } from "./project.fixtures.js";
import { ProjectRefused } from "./project-refused.js";

describe("changeProjectLimit", () => {
  it("changes how many of the Project's Tasks may be started at once, and announces it", () => {
    const change = changeProjectLimit(aProject(), PROJECT_LIMIT_MAX);

    expect(change?.project.projectLimit).toBe(PROJECT_LIMIT_MAX);
    expect(change?.event).toBeInstanceOf(ProjectLimitChanged);
    expect(change?.event).toMatchObject({
      projectId: "admin-panel",
      projectLimit: PROJECT_LIMIT_MAX,
    });
  });

  it.each([0, PROJECT_LIMIT_MAX + 1, 1.5])("refuses %s with the reason", (projectLimit) => {
    expect(() => changeProjectLimit(aProject(), projectLimit)).toThrow(
      new ProjectRefused(["The Project limit is a whole number of Tasks from 1 to 12."]),
    );
  });
});

describe("changePublishingLine", () => {
  it("sets the before publishing line, trimmed, and announces it", () => {
    const change = changePublishingLine(
      aProject(),
      "beforePublishingCommand",
      " npx changeset version ",
    );

    expect(change?.project.beforePublishingCommand).toBe("npx changeset version");
    expect(change?.event).toBeInstanceOf(ProjectBeforePublishingCommandChanged);
    expect(change?.event).toMatchObject({
      projectId: "admin-panel",
      commandLine: "npx changeset version",
    });
  });

  it("clears the after publishing line when given blank, as blank runs nothing", () => {
    const change = changePublishingLine(
      aProject({ afterPublishingCommand: "gh workflow run release.yml" }),
      "afterPublishingCommand",
      "  ",
    );

    expect(change?.project.afterPublishingCommand).toBe("");
    expect(change?.event).toBeInstanceOf(ProjectAfterPublishingCommandChanged);
  });

  it("changes nothing when the line is already that, and refuses more than one line", () => {
    expect(changePublishingLine(aProject(), "afterPublishingCommand", "")).toBeUndefined();
    expect(() =>
      changePublishingLine(aProject(), "afterPublishingCommand", "npm run a\nnpm run b"),
    ).toThrow(new ProjectRefused(["The after publishing command must be one line."]));
  });
});

const withTicks = (pipelineId: string | null, untickedStages: string[]) =>
  aProject({ pipelineForPublishingABranch: { pipelineId, untickedStages } });

describe("changePipelineForPublishingABranch", () => {
  const pipeline = {
    name: "Publish a branch",
    stages: [
      { key: "lint", name: "Lint", kind: "script" },
      { key: "review", name: "Review", kind: "agent" },
      { key: "publish", name: "Publish", kind: "publish" },
    ],
  };

  it("unticks Stages, in the Pipeline's order and without duplicates, and announces it", () => {
    const change = changePipelineForPublishingABranch(
      aProject(),
      { untickedStages: ["review", "lint", "review"] },
      pipeline,
    );

    expect(change?.project.pipelineForPublishingABranch).toEqual({
      pipelineId: null,
      untickedStages: ["lint", "review"],
    });
    expect(change?.event).toBeInstanceOf(ProjectPipelineForPublishingABranchChanged);
    expect(change?.event).toMatchObject({ projectId: "admin-panel", pipelineId: null });
  });

  it("resets the ticks when another Pipeline is chosen, then applies ticks given with it", () => {
    const reset = changePipelineForPublishingABranch(
      withTicks(null, ["lint"]),
      { pipelineId: "mine" },
      pipeline,
    );
    const given = changePipelineForPublishingABranch(
      withTicks(null, ["lint"]),
      { pipelineId: "mine", untickedStages: ["review"] },
      pipeline,
    );

    expect(reset?.project.pipelineForPublishingABranch).toEqual({
      pipelineId: "mine",
      untickedStages: [],
    });
    expect(given?.project.pipelineForPublishingABranch).toEqual({
      pipelineId: "mine",
      untickedStages: ["review"],
    });
  });

  it("stores the built-in Pipeline as null and drops keys of Stages since removed", () => {
    const change = changePipelineForPublishingABranch(
      withTicks("mine", ["gone", "lint"]),
      { pipelineId: "publish-a-branch", untickedStages: ["lint"] },
      pipeline,
    );
    const dropped = changePipelineForPublishingABranch(
      withTicks(null, ["gone", "lint"]),
      { untickedStages: undefined, pipelineId: "publish-a-branch" },
      pipeline,
    );

    expect(change?.project.pipelineForPublishingABranch).toEqual({
      pipelineId: null,
      untickedStages: ["lint"],
    });
    expect(dropped?.project.pipelineForPublishingABranch.untickedStages).toEqual(["lint"]);
  });

  it("refuses a key that is no Stage of the Pipeline and unticking a Publish Stage", () => {
    expect(() =>
      changePipelineForPublishingABranch(aProject(), { untickedStages: ["nope"] }, pipeline),
    ).toThrow(new ProjectRefused(["nope is not a Stage of Publish a branch."]));
    expect(() =>
      changePipelineForPublishingABranch(aProject(), { untickedStages: ["publish"] }, pipeline),
    ).toThrow(new ProjectRefused(["Publish always runs."]));
  });

  it("changes nothing when it already is so", () => {
    expect(
      changePipelineForPublishingABranch(aProject(), { pipelineId: "publish-a-branch" }, pipeline),
    ).toBeUndefined();
    expect(
      changePipelineForPublishingABranch(
        withTicks(null, ["lint"]),
        { untickedStages: ["lint"] },
        pipeline,
      ),
    ).toBeUndefined();
  });
});

describe("changeAndroidVersion", () => {
  const installed = ["API 37.2 · Google APIs", "API 36 · Google APIs"];

  it("chooses an installed version, and announces it", () => {
    const change = changeAndroidVersion(aProject(), "API 36 · Google APIs", installed);

    expect(change?.project.androidVersion).toBe("API 36 · Google APIs");
    expect(change?.event).toBeInstanceOf(ProjectAndroidVersionChanged);
  });

  it("goes back to Newest installed with none installed", () => {
    const project = aProject({ androidVersion: "API 36 · Google APIs" });

    expect(changeAndroidVersion(project, null, [])?.project.androidVersion).toBeNull();
  });

  it("changes nothing for the version already set, installed or not", () => {
    const project = aProject({ androidVersion: "API 30 · Google APIs" });

    expect(changeAndroidVersion(project, "API 30 · Google APIs", installed)).toBeUndefined();
  });

  it.each([
    [
      installed,
      '"API 30" isn\'t installed on this workstation. Installed: API 37.2 · Google APIs, API 36 · Google APIs.',
    ],
    [[], "No Android version is installed on this workstation."],
  ])("refuses a version that isn't installed (%#)", (versions, reason) => {
    expect(() => changeAndroidVersion(aProject(), "API 30", versions)).toThrow(
      new ProjectRefused([reason]),
    );
  });
});
