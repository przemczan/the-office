import { describe, expect, it } from "vitest";
import { builtInPipelines } from "./built-in-pipelines.js";
import {
  addedPipeline,
  copiedPipeline,
  pipelineEditFlags,
  pipelineEditProblems,
  missingCommandProblems,
  pipelineUse,
  publishStageProblems,
  proposedStagesProblems,
  removalProblems,
  savedPipeline,
  type PipelineEdit,
} from "./library-pipeline.js";
import type { Pipeline } from "./pipeline.js";
import { PipelineAdded, PipelineSaved } from "./pipeline-library-events.js";
import { agentStage, publishStage, scriptStage, straightLine } from "./stage.fixtures.js";
import type { RoleFilling } from "./stage-staffing.js";

const DEVELOPER_HIRED = new Map<string, RoleFilling>([
  ["developer", { title: "Developer", person: { name: "Ada", taskLimit: 3 } }],
]);

const NO_USE = {
  defaultFor: [],
  publishingABranchFor: [],
  notStarted: 0,
  running: 0,
  initiatives: [],
};

function anEdit(fields: Partial<PipelineEdit> = {}): PipelineEdit {
  return {
    name: "Nightly",
    description: "For the nightly run.",
    stages: [agentStage(), scriptStage()],
    ...fields,
  };
}

describe("pipelineEditProblems", () => {
  it("allows a named Pipeline whose Stages can run", () => {
    expect(pipelineEditProblems(anEdit(), builtInPipelines, [])).toEqual([]);
  });

  it("wants a name, and one no other Pipeline has in any case", () => {
    expect(pipelineEditProblems(anEdit({ name: "  " }), [], [])).toEqual([
      { level: "problem", text: "Give the Pipeline a name." },
    ]);
    expect(pipelineEditProblems(anEdit({ name: " full " }), builtInPipelines, [])).toEqual([
      { level: "problem", text: 'Another Pipeline is named "full".' },
    ]);
  });

  it("checks the Stages as the Stage editor does", () => {
    const stages = [
      agentStage(),
      agentStage({ key: "review", name: "Review", role: "reviewer", session: "continue" }),
      scriptStage({ command: "install" }),
    ];

    expect(pipelineEditProblems(anEdit({ stages }), [], []).map(({ text }) => text)).toEqual([
      "Stage 2 · Review: continuing a session needs the same Role or the same duty in the Stage before.",
      'Stage 3 · Tests: runs "install", which is kept for The Office\'s own use.',
    ]);
    expect(pipelineEditProblems(anEdit({ stages: [] }), [], [])).toEqual([
      { level: "problem", text: "A Pipeline needs at least one Stage." },
    ]);
  });
});

describe("pipelineEditFlags", () => {
  it("flags a Role nobody fills, never hired or let go", () => {
    const stages = [
      agentStage({ role: "devops" }),
      agentStage({ key: "ship", name: "Ship", role: "designer" }),
    ];
    const roles = new Map<string, RoleFilling>([
      ["devops", { title: "Devops", person: undefined, letGoPerson: "Dana" }],
    ]);

    expect(pipelineEditFlags(anEdit({ stages }), roles).map(({ text }) => text)).toEqual([
      "Stage 1 · Implement: Dana was let go from Devops; hire Dana back, hire someone else, or choose who works it.",
      "Stage 2 · Ship: nobody fills designer; hire someone or choose who works it.",
    ]);
  });

  it("flags a Role whose person's Task limit is none (spec §2.3)", () => {
    const roles = new Map<string, RoleFilling>([
      ["consultant", { title: "Consultant", person: { name: "Kai", taskLimit: "none" } }],
    ]);

    expect(
      pipelineEditFlags(anEdit({ stages: [agentStage({ role: "consultant" })] }), roles).map(
        ({ text }) => text,
      ),
    ).toEqual([
      "Stage 1 · Implement: Kai's Task limit is none, so Consultant only talks and can't work a Stage.",
    ]);
  });

  it("flags nothing when someone with a Task limit fills every Role", () => {
    expect(pipelineEditFlags(anEdit(), DEVELOPER_HIRED)).toEqual([]);
  });
});

describe("proposedStagesProblems", () => {
  const nightly: Pipeline = { id: "nightly-id", ...anEdit() };
  const proposed = [...nightly.stages, scriptStage({ key: "lint", name: "Lint", command: "lint" })];

  it("allows new Stages for a Pipeline whose Stages are as they were when proposed", () => {
    // A field left undefined is the same as one left out, as the Stages are kept.
    const drafted = [agentStage({ effort: undefined }), ...nightly.stages.slice(1)];

    expect(proposedStagesProblems(nightly, drafted, proposed, builtInPipelines, [])).toEqual([]);
  });

  it("refuses them once the Pipeline's Stages changed since", () => {
    const changed: Pipeline = { ...nightly, stages: [agentStage()] };

    expect(proposedStagesProblems(changed, nightly.stages, proposed, [], [])).toEqual([
      { level: "problem", text: "Nightly's Stages changed since this was proposed." },
    ]);
  });

  it("refuses what the library editor refuses, and Stages that change nothing", () => {
    expect(
      proposedStagesProblems(nightly, nightly.stages, [], [], []).map(({ text }) => text),
    ).toEqual(["A Pipeline needs at least one Stage."]);
    expect(proposedStagesProblems(nightly, nightly.stages, nightly.stages, [], [])).toEqual([
      {
        level: "problem",
        text: "Nothing changes: give the Pipeline's Stages as they should be, all of them.",
      },
    ]);
  });
});

describe("addedPipeline and savedPipeline", () => {
  it("keep the id and the Stages, with the name and description trimmed", () => {
    const edit = anEdit({ name: " Nightly ", description: " Runs at night. " });

    const added = addedPipeline("nightly-id", edit);
    expect(added.pipeline).toEqual({
      id: "nightly-id",
      name: "Nightly",
      description: "Runs at night.",
      stages: straightLine(edit.stages),
    });
    expect(added.event).toBeInstanceOf(PipelineAdded);
    const saved = savedPipeline("nightly-id", edit);
    expect(saved.event).toBeInstanceOf(PipelineSaved);
    expect(saved.event.pipelineId).toBe("nightly-id");
  });
});

describe("copiedPipeline", () => {
  const full = builtInPipelines[0]!;

  it("copies the Stages under the original's name with (copy)", () => {
    const { pipeline, event } = copiedPipeline("copy-id", full, builtInPipelines, []);

    expect(pipeline).toEqual({ ...full, id: "copy-id", name: "Full (copy)" });
    expect(event).toMatchObject({ pipelineId: "copy-id" });
  });

  it("numbers a copy whose name is taken", () => {
    const library: Pipeline[] = [
      ...builtInPipelines,
      { ...full, id: "first-copy", name: "Full (copy)" },
      { ...full, id: "second-copy", name: "full (COPY 2)" },
    ];

    expect(copiedPipeline("copy-id", full, library, []).pipeline.name).toBe("Full (copy 3)");
  });
});

describe("pipelineUse", () => {
  it("counts the Projects naming it their default, and its Tasks not started and running", () => {
    const projects = [
      { id: "site", name: "Site", defaultPipeline: "full", commands: [] },
      { id: "app", name: "App", defaultPipeline: "quick-fix", commands: [] },
    ];
    const tasks = [
      { state: "backlog", projectId: "site", pipelineId: "full" },
      { state: "planning", projectId: "site", pipelineId: "full" },
      { state: "ready", projectId: "site", pipelineId: "full" },
      { state: "in-progress", projectId: "site", pipelineId: "full" },
      { state: "waiting-on-you", projectId: "site", pipelineId: "full" },
      { state: "paused", projectId: "site", pipelineId: "full" },
      { state: "done", projectId: "site", pipelineId: "full" },
      { state: "dropped", projectId: "site", pipelineId: "full" },
      { state: "ready", projectId: "site", pipelineId: "quick-fix" },
    ];

    expect(pipelineUse("full", projects, tasks, [])).toEqual({
      defaultFor: [{ projectId: "site", name: "Site" }],
      publishingABranchFor: [],
      notStarted: 3,
      running: 3,
      initiatives: [],
    });
  });

  it("names the shaping and active Initiatives naming it, never a done or dropped one", () => {
    const initiatives = [
      { name: "Checkout", state: "shaping", projectId: "site", pipelineId: "full" },
      // On it in two Projects, still named once.
      { name: "Search", state: "active", projectId: "site", pipelineId: "full" },
      { name: "Search", state: "active", projectId: "app", pipelineId: "full" },
      { name: "Login", state: "done", projectId: "site", pipelineId: "full" },
      { name: "Themes", state: "dropped", projectId: "app", pipelineId: "full" },
      { name: "Billing", state: "active", projectId: "app", pipelineId: "quick-fix" },
      // Its Publishing Task walks its own copy of the Stages now.
      { name: "Exports", state: "active", projectId: "app", pipelineId: "full", started: true },
    ].map(({ started = false, ...initiative }) => ({ ...initiative, pipelineStarted: started }));

    expect(pipelineUse("full", [], [], initiatives).initiatives).toEqual(["Checkout", "Search"]);
  });

  it("names an Initiative whose Pipeline started in one Project's Publishing Task but not another's", () => {
    const initiatives = [
      {
        name: "Search",
        state: "active",
        projectId: "site",
        pipelineId: "full",
        pipelineStarted: true,
      },
      {
        name: "Search",
        state: "active",
        projectId: "app",
        pipelineId: "full",
        pipelineStarted: false,
      },
    ];

    expect(pipelineUse("full", [], [], initiatives).initiatives).toEqual(["Search"]);
  });
});

describe("removalProblems", () => {
  it("allows removing a Pipeline nobody needs, even with Tasks running on their copy", () => {
    expect(removalProblems("nightly", { ...NO_USE, running: 2 })).toEqual([]);
  });

  it("can't be removed while a Routine names it, naming the Routine and its Project", () => {
    expect(removalProblems("nightly", NO_USE, [{ title: "Updates", projectName: "App" }])).toEqual([
      "The Routine Updates of App names it; choose another Pipeline for it first.",
    ]);
  });

  it("always keeps the Onboard Pipeline, which onboarding uses", () => {
    expect(removalProblems("onboard", NO_USE)).toEqual([
      "Onboarding uses the Onboard Pipeline, so it stays in the library.",
    ]);
  });

  it("always keeps the Set up run environment Pipeline, which a set-up Task uses", () => {
    expect(removalProblems("set-up-run-environment", NO_USE)).toEqual([
      "Setting up a run environment uses the Set up run environment Pipeline, so it stays in the library.",
    ]);
  });

  it("always keeps the Set up test targets Pipeline, which a set-up Task uses", () => {
    expect(removalProblems("set-up-test-targets", NO_USE)).toEqual([
      "Setting up test targets uses the Set up test targets Pipeline, so it stays in the library.",
    ]);
  });

  it("always keeps the Resolve conflicts Pipeline, which a Conflict resolution Task uses", () => {
    expect(removalProblems("resolve-conflicts", NO_USE)).toEqual([
      "Resolving a pull request's conflicts uses the Resolve conflicts Pipeline, so it stays in the library.",
    ]);
  });

  it("names the Projects whose default it is and the Tasks that haven't started", () => {
    const use = {
      defaultFor: [
        { projectId: "site", name: "Site" },
        { projectId: "app", name: "App" },
      ],
      publishingABranchFor: [],
      notStarted: 2,
      running: 0,
      initiatives: [],
    };

    expect(removalProblems("nightly", use)).toEqual([
      "It is the default Pipeline of Site, App; choose another default first.",
      "2 Tasks that haven't started use it; swap their Pipeline first.",
    ]);
    expect(removalProblems("nightly", { ...NO_USE, notStarted: 1 })).toEqual([
      "A Task that hasn't started uses it; swap that Task's Pipeline first.",
    ]);
  });

  it("always keeps the Publish a branch Pipeline, which publishing a branch uses", () => {
    expect(removalProblems("publish-a-branch", NO_USE)).toEqual([
      "Publishing a branch uses the Publish a branch Pipeline, so it stays in the library.",
    ]);
  });

  it("names the Projects that publish a branch with it", () => {
    const use = {
      ...NO_USE,
      publishingABranchFor: [
        { projectId: "site", name: "Site" },
        { projectId: "app", name: "App" },
      ],
    };

    expect(removalProblems("nightly", use)).toEqual([
      "It is the Pipeline for publishing a branch of Site, App; choose another there first.",
    ]);
  });

  it("names each Initiative that names it", () => {
    expect(removalProblems("nightly", { ...NO_USE, initiatives: ["Checkout", "Search"] })).toEqual([
      "The Initiative Checkout names it; choose another Pipeline for it first.",
      "The Initiative Search names it; choose another Pipeline for it first.",
    ]);
  });
});

describe("publishing a branch", () => {
  const projects = [
    { id: "site", name: "Site", defaultPipeline: "full", commands: [{ key: "test" }] },
    {
      id: "app",
      name: "App",
      defaultPipeline: "full",
      pipelineForPublishingABranch: { pipelineId: "nightly", untickedStages: [] },
      commands: [],
    },
    {
      id: "api",
      name: "Api",
      defaultPipeline: "full",
      pipelineForPublishingABranch: { pipelineId: null, untickedStages: [] },
      commands: [],
    },
  ];

  it("names the Projects with it as their Pipeline for publishing a branch, none naming nothing for another", () => {
    expect(pipelineUse("publish-a-branch", projects, [], []).publishingABranchFor).toEqual([
      { projectId: "site", name: "Site" },
      { projectId: "api", name: "Api" },
    ]);
    expect(pipelineUse("nightly", projects, [], []).publishingABranchFor).toEqual([
      { projectId: "app", name: "App" },
    ]);
  });

  it("refuses a save adding a command a Project publishing a branch with it lacks", () => {
    expect(
      missingCommandProblems("nightly", [scriptStage({ command: "build" })], projects, [], []),
    ).toEqual([
      expect.objectContaining({
        text: "Stage 1 · Tests: App has no command build (it is its Pipeline for publishing a branch)",
      }),
    ]);
  });

  it("refuses a save taking the Publish Stage out, naming each Project", () => {
    const problems = publishStageProblems("nightly", [scriptStage()], projects);

    expect(problems).toHaveLength(1);
    expect(JSON.stringify(problems)).toContain("App publishes a branch with this Pipeline");
    expect(publishStageProblems("nightly", [publishStage()], projects)).toEqual([]);
    expect(publishStageProblems("other", [scriptStage()], projects)).toEqual([]);
  });
});
