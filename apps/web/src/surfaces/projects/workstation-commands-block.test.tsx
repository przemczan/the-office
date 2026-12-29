import type { Project, WorkstationCommandRun } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { closePage, openPage, shownText, stubService, until } from "../../shell/page.fixtures.tsx";
import { PIPELINE_FOR_PUBLISHING_A_BRANCH } from "../../shell/pipelines/publishing-a-branch.fixtures.ts";
import { WorkstationCommandsBlock } from "./workstation-commands-block.tsx";

const PROJECT: Project = {
  id: "shop",
  name: "Shop",
  path: "/projects/shop",
  baseBranch: "main",
  mark: { label: "SH", colour: "teal" },
  installCommand: "npm ci",
  commands: [],
  installInputs: [],
  publishingMode: "merge",
  defaultPipeline: "full",
  icon: { light: null, dark: null },
  logo: { light: null, dark: null },
  repositoryUrl: null,
  beforePublishingCommand: "",
  afterPublishingCommand: "",
  deleteMergedBranches: false,
  askWhenNotReportedMet: true,
  environment: { set: [], unset: [], prependPath: [] },
  useProjectSkills: true,
  projectSkillsOff: [],
  engine: {
    default: null,
    force: null,
    people: [],
    standIns: { useOwnList: false, engineIds: [] },
  },
  runEnvironment: "on",
  features: {
    "connected-devices": true,
    "test-targets": true,
    "github-issues": true,
    "run-environment": true,
    actions: true,
  },
  androidVersion: null,
  projectLimit: 1,
  addedAt: "2026-11-01T10:00:00.000Z",
  codeHost: "GitHub",
  kindDefaultPipelines: { feature: null, bug: null, chore: null },
  defaultPipelineOfKind: { feature: "full", bug: "full", chore: "full" },
  pipelineForPublishingABranch: PIPELINE_FOR_PUBLISHING_A_BRANCH,
  projectSpace: null,
  issueSettings: {
    autoImportLabel: null,
    closeOnDone: true,
    commentOnStartAndDone: false,
    closeOnDrop: false,
  },
  ciFailureSettings: { createTasks: false, autoMode: false },
};

function run(more: Partial<WorkstationCommandRun>): WorkstationCommandRun {
  return {
    id: "6f1c1f0e-8f0e-4c8a-9a0e-0a3b8f3a0001",
    projectId: PROJECT.id,
    commandLine: "apt-get install -y golang",
    why: "Go is missing.",
    askedBy: { roleKey: "devops", name: "Dana" },
    threadId: "thread-1",
    startedAt: "2026-11-02T10:00:00.000Z",
    durationMs: 12_000,
    outcome: "passed",
    exitCode: 0,
    output: "Setting up golang\n",
    ...more,
  };
}

async function shown(runs: WorkstationCommandRun[]): Promise<HTMLElement> {
  stubService({
    [`GET /api/projects/${PROJECT.id}/workstation-commands`]: () => ({
      status: 200,
      body: { runs },
    }),
  });
  const { page } = await openPage("/", {
    "/": () => <WorkstationCommandsBlock project={PROJECT} />,
  });
  await until(() => expect(page.textContent).toContain("Workstation commands"));
  return page;
}

describe("the Workstation commands block", () => {
  afterEach(closePage);

  it("says plainly that none has run", async () => {
    const page = await shown([]);
    await until(() =>
      expect(shownText(page)).toContain("No Workstation command has run for this Project yet."),
    );
    expect(shownText(page)).toContain("Commands an Agent ran on the workstation");
  });

  it("lists each run with who asked, who approved, its outcome, exit code and duration", async () => {
    const page = await shown([
      run({ approvedBy: "Przemek" }),
      run({
        id: "6f1c1f0e-8f0e-4c8a-9a0e-0a3b8f3a0002",
        commandLine: "make deps",
        outcome: "failed",
        exitCode: 2,
        output: "no rule",
      }),
    ]);
    await until(() => expect(page.querySelectorAll("li.workstation-command")).toHaveLength(2));

    const [first, second] = [...page.querySelectorAll("li.workstation-command")];
    expect(first?.querySelector("code")?.textContent).toBe("apt-get install -y golang");
    expect(first?.textContent).toContain("Asked by Dana");
    expect(first?.textContent).toContain("Approved by Przemek");
    expect(first?.textContent).toContain("Passed");
    expect(first?.textContent).toContain("exit code 0");
    expect(first?.textContent).toContain("12 s");
    expect(second?.textContent).toContain("Allowed by their Authority");
    expect(second?.textContent).toContain("Failed");
    expect(second?.textContent).toContain("exit code 2");
  });

  it("keeps the output collapsed until it is shown", async () => {
    const page = await shown([run({})]);
    await until(() => expect(page.querySelector("li.workstation-command")).not.toBeNull());
    expect(page.querySelector("pre")).toBeNull();

    const toggle = [...page.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Show the output"),
    );
    act(() => toggle?.click());

    expect(page.querySelector("pre")?.textContent).toBe("Setting up golang\n");
  });
});
