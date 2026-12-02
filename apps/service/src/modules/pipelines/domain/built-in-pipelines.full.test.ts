import { describe, expect, it } from "vitest";
import {
  builtInPipelines,
  ONBOARD_PIPELINE,
  PUBLISH_A_BRANCH_PIPELINE,
  RESOLVE_CONFLICTS_PIPELINE,
  SET_UP_RUN_ENVIRONMENT_PIPELINE,
  SET_UP_TEST_TARGETS_PIPELINE,
} from "./built-in-pipelines.js";
import { builtInPipelinesBeforeFlows } from "./built-in-pipelines-before-flows.fixtures.js";
import { asFlow } from "./flow.js";
import { CARD_WIDTH, estimatedCardHeight } from "./positions.js";
import { stageProblems } from "./pipeline.js";
import { ENDED_CONFLICT, RESOLVE_KEY, RESOLVE_TEST_KEY } from "./publish-stages.js";
import { RESOLVE_TEMPLATE_BRIEF } from "./resolve-template.js";
import { ENDED_FAILED } from "./route.js";
import { stageWorker, type Stage } from "./stage.js";

function stagesOf(name: string): string[] {
  const pipeline = builtInPipelines.find((builtIn) => builtIn.name === name);
  return pipeline?.stages.map((stage) => stage.name) ?? [];
}

function lastStageOf(id: string): Stage | undefined {
  return builtInPipelines.find((pipeline) => pipeline.id === id)?.stages.at(-1);
}

function publishOf(id: string): Stage | undefined {
  return builtInPipelines
    .find((pipeline) => pipeline.id === id)
    ?.stages.find(({ key }) => key === "publish");
}

describe("the built-in Pipelines", () => {
  it("are Full, Quick fix, Document, Onboard, Proof of concept, Set up run environment, Resolve conflicts, Set up test targets and Publish a branch, each with its own id", () => {
    expect(builtInPipelines.map((pipeline) => pipeline.name)).toEqual([
      "Full",
      "Quick fix",
      "Document",
      "Onboard",
      "Proof of concept",
      "Set up run environment",
      "Resolve conflicts",
      "Set up test targets",
      "Publish a branch",
    ]);
    expect(new Set(builtInPipelines.map((pipeline) => pipeline.id)).size).toBe(9);
  });

  it("follow the Stages of spec §2.3 in the order their old places gave, the conflict chain under the Stages before Publish", () => {
    expect(stagesOf("Full")).toEqual([
      "Implement",
      "Tests",
      "Resolve",
      "Review & fix",
      "Test after Resolve",
      "Publish",
    ]);
    expect(stagesOf("Quick fix")).toEqual([
      "Implement",
      "Resolve",
      "Tests",
      "Test after Resolve",
      "Publish",
    ]);
    expect(stagesOf("Document")).toEqual(["Produce", "Review & fix"]);
    expect(stagesOf("Onboard")).toEqual([
      "Onboard",
      "Resolve",
      "Verify",
      "Test after Resolve",
      "Publish",
    ]);
    expect(stagesOf("Proof of concept")).toEqual(["Implement", "Tests", "Publish"]);
    expect(stagesOf("Set up run environment")).toEqual([
      "Set up",
      "Resolve",
      "Verify",
      "Test after Resolve",
      "Publish",
    ]);
    expect(stagesOf("Resolve conflicts")).toEqual(["Resolve conflicts", "Test", "Publish"]);
    expect(stagesOf("Set up test targets")).toEqual(["Set up test targets"]);
    expect(stagesOf("Publish a branch")).toEqual(["Tests", "Review the diff", "Publish"]);
  });

  it.each(builtInPipelines.map((pipeline) => [pipeline.name, pipeline] as const))(
    "%s can run",
    (_name, pipeline) => {
      expect(stageProblems(pipeline.stages)).toEqual([]);
    },
  );

  it("have every Agent Stage name Implements in a fresh session, but Devops' Pipelines' Onboards and repairs Projects", () => {
    const agentStages = builtInPipelines.flatMap((pipeline) =>
      pipeline.stages.flatMap((stage) =>
        stage.kind === "agent" ? [[pipeline.id, stageWorker(stage), stage.session]] : [],
      ),
    );

    expect(agentStages).toEqual(
      agentStages.map(([id]) => [
        id,
        {
          duty:
            id === ONBOARD_PIPELINE ||
            id === SET_UP_RUN_ENVIRONMENT_PIPELINE ||
            id === SET_UP_TEST_TARGETS_PIPELINE
              ? "onboards-projects"
              : "implements",
        },
        "fresh",
      ]),
    );
  });

  it("give each Agent Stage the budgets before it plus its own, as budgets count the whole Task, and Resolve 250k more than the largest", () => {
    const budgets = builtInPipelines.map((pipeline) => [
      pipeline.name,
      pipeline.stages.flatMap((stage) => (stage.kind === "agent" ? [stage.budget] : [])),
    ]);

    expect(budgets).toEqual([
      ["Full", [250_000, 620_000, 370_000]],
      ["Quick fix", [200_000, 450_000]],
      ["Document", [80_000, 120_000]],
      ["Onboard", [150_000, 400_000]],
      ["Proof of concept", [200_000]],
      ["Set up run environment", [150_000, 400_000]],
      ["Resolve conflicts", [150_000]],
      ["Set up test targets", [100_000]],
      ["Publish a branch", []],
    ]);
  });

  it.each(
    builtInPipelines
      .filter(({ id }) => id !== PUBLISH_A_BRANCH_PIPELINE)
      .map((pipeline) => [pipeline.name, pipeline] as const),
  )(
    "%s is the flow its earlier list with on-failure settings and a Script publish Stage reads as",
    (_name, pipeline) => {
      const before = builtInPipelinesBeforeFlows.find(({ id }) => id === pipeline.id);

      expect(pipeline.stages).toEqual(asFlow(before?.stages ?? []));
    },
  );

  it.each(builtInPipelines.map((pipeline) => [pipeline.name, pipeline] as const))(
    "%s stands with no card over another, by the estimated card heights",
    (_name, pipeline) => {
      const boxes = pipeline.stages.map((stage) => ({
        key: stage.key,
        x: stage.position!.x,
        y: stage.position!.y,
        height: estimatedCardHeight(stage),
      }));
      const overlapping = boxes.flatMap((one, index) =>
        boxes
          .slice(index + 1)
          .filter(
            (other) =>
              one.x < other.x + CARD_WIDTH &&
              other.x < one.x + CARD_WIDTH &&
              one.y < other.y + other.height &&
              other.y < one.y + one.height,
          )
          .map((other) => [one.key, other.key]),
      );

      expect(overlapping).toEqual([]);
    },
  );

  it("send failed tests back to Implement by a failure route placed first, and end in a Publish Stage", () => {
    for (const name of ["Full", "Quick fix", "Proof of concept"]) {
      const stages = builtInPipelines.find((pipeline) => pipeline.name === name)!.stages;

      expect(stages.find((stage) => stage.key === "tests")?.routes?.[0]).toMatchObject({
        to: "implement",
        condition: ENDED_FAILED,
      });
      expect(stages.find(({ key }) => key === "publish")).toMatchObject({
        kind: "publish",
        optional: false,
      });
    }
  });

  it("send Onboard's failed Verify back to Onboard, where Devops can propose the commands", () => {
    const stages = builtInPipelines.find(({ id }) => id === ONBOARD_PIPELINE)!.stages;

    expect(stages.find(({ key }) => key === "verify")).toMatchObject({
      kind: "script",
      command: "test",
      routes: [{ to: "onboard", condition: ENDED_FAILED, limit: 2 }, { to: "publish" }],
    });
  });

  it("publish Onboard's fixes by the publishing mode, and push Proof of concept's branch only", () => {
    expect(publishOf(ONBOARD_PIPELINE)).toEqual({
      kind: "publish",
      key: "publish",
      name: "Publish",
      optional: false,
      routes: [
        { to: RESOLVE_KEY, toName: "Resolve", condition: ENDED_CONFLICT, limit: 3 },
        { to: null, condition: null, limit: null },
      ],
      position: { x: 616, y: 0 },
    });
    expect(publishOf("proof-of-concept")).toMatchObject({ publishTarget: "branch-only" });
    expect(publishOf("proof-of-concept")?.routes).toEqual([
      { to: null, condition: null, limit: null },
    ]);
  });

  it("resolve a conflict by the chain: Resolve, linked to its template, then Test after Resolve, then Publish", () => {
    const stages = builtInPipelines.find(({ id }) => id === "full")!.stages;

    expect(stages.find(({ key }) => key === RESOLVE_KEY)).toEqual({
      kind: "agent",
      key: RESOLVE_KEY,
      name: "Resolve",
      duty: "implements",
      brief: RESOLVE_TEMPLATE_BRIEF,
      session: "fresh",
      budget: 620_000,
      optional: false,
      mergeBaseFirst: true,
      templateId: "resolve",
      routes: [
        { to: RESOLVE_TEST_KEY, toName: "Test after Resolve", condition: null, limit: null },
      ],
      position: { x: 308, y: 170 },
    });
    expect(stages.find(({ key }) => key === RESOLVE_TEST_KEY)).toMatchObject({
      kind: "script",
      command: "test",
      routes: [
        { to: RESOLVE_KEY, condition: ENDED_FAILED, limit: 2 },
        { to: "publish", condition: null, limit: null },
      ],
      position: { x: 616, y: 170 },
    });
  });

  it("resolve a pull request's conflicts on its branch: merge, test, push the branch only", () => {
    const stages = builtInPipelines.find(({ id }) => id === RESOLVE_CONFLICTS_PIPELINE)!.stages;

    expect(stages[0]).toMatchObject({ kind: "agent", key: "resolve-conflicts" });
    if (stages[0]?.kind !== "agent") return;
    expect(stages[0].brief).toContain("update_branch");
    expect(stages[0].brief).toContain("never a rebase");
    expect(stages[0].brief).toContain("run_project_command test");
    expect(stages[0].brief).toContain("end the Stage failed and write why in the Handover note");
    expect(stages[1]).toMatchObject({
      kind: "script",
      command: "test",
      routes: [{ to: "resolve-conflicts", condition: ENDED_FAILED, limit: 2 }, { to: "publish" }],
    });
    expect(lastStageOf(RESOLVE_CONFLICTS_PIPELINE)).toMatchObject({
      kind: "publish",
      publishTarget: "branch-only",
    });
  });

  it("publish a branch by Tests, a Review the diff Gate and Publish, on plain routes only", () => {
    const stages = builtInPipelines.find(({ id }) => id === PUBLISH_A_BRANCH_PIPELINE)!.stages;

    expect(stages.map(({ kind, key, routes }) => [kind, key, routes?.map(({ to }) => to)])).toEqual(
      [
        ["script", "tests", ["review-the-diff"]],
        ["gate", "review-the-diff", ["publish"]],
        ["publish", "publish", [null]],
      ],
    );
    expect(stages.flatMap(({ routes }) => routes ?? []).every(({ condition }) => !condition)).toBe(
      true,
    );
    expect(stages.find(({ key }) => key === "tests")).toMatchObject({ command: "test" });
  });

  it("set up test targets in one Agent Stage that changes no file, names only the entry points spec 2.12 allows and ends with change_project_settings, ruled by the Role card's Authority, with no Publish", () => {
    const stages = builtInPipelines.find(({ id }) => id === SET_UP_TEST_TARGETS_PIPELINE)!.stages;

    expect(stages).toHaveLength(1);
    expect(stages[0]).toMatchObject({ kind: "agent", key: "set-up-test-targets" });
    if (stages[0]?.kind !== "agent") return;
    expect(stages[0].brief).toContain("change no file");
    expect(stages[0].brief).toContain("entry points spec 2.12 allows");
    expect(stages[0].brief).toContain(
      "End with change_project_settings, giving every target at once; your Role card's Authority rules it, so it may come back as a Proposal the user applies with a click.",
    );
  });

  it("onboards a Project setting its commands and then its Actions with change_project_settings, ruled by the Role card's Authority", () => {
    const onboard = builtInPipelines.find(({ id }) => id === ONBOARD_PIPELINE)!.stages[0];

    expect(onboard).toMatchObject({ kind: "agent", key: "onboard" });
    if (onboard?.kind !== "agent") return;
    expect(onboard.brief).toContain(
      "Set its commands with change_project_settings when they are missing or wrong.",
    );
    expect(onboard.brief).toContain(
      "Once its commands and test targets are set, add with change_project_settings the Actions its repository suggests",
    );
    expect(onboard.brief).toContain(
      "Your Role card's Authority rules each change, so one may come back as a Proposal the user applies with a click: an Action that leaves the workstation and a Secret variable's value are ruled alike. Set Publishing with change_publishing_mode, change_before_publishing_command and change_after_publishing_command.",
    );
    expect(onboard.brief).toContain("Run run_environment_check until it passes before you end.");
  });

  it("set up run environment checks the environment on the Task's branch after writing it", () => {
    const setUp = builtInPipelines
      .find(({ id }) => id === SET_UP_RUN_ENVIRONMENT_PIPELINE)!
      .stages.find(({ key }) => key === "set-up");

    expect(setUp).toMatchObject({ kind: "agent" });
    if (setUp?.kind !== "agent") return;
    expect(setUp.brief).toContain(
      "Then commit your work so far with update_branch, run run_environment_check on the Task's branch and fix what fails until it passes.",
    );
  });
});
