import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Initiative, Project, TargetBranchChoices, Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { projectQueries } from "../../api/projects.ts";
import { initiativeQueries, taskQueries } from "../../api/work.ts";
import { ToastProvider } from "../../shell/toasts.tsx";
import { TargetBranchSection } from "./target-branch-section.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK: Task = {
  id: "00000000-0000-4000-8000-000000000031",
  title: "Sign-in keeps the page",
  description: "",
  projectId: "firmware",
  priority: "normal",
  tags: [],
  state: "backlog",
  plan: "",
  pausedBy: null,
  engineStandIns: [],
  resumesAt: null,
  autoMode: false,
  ownAutoMode: null,
  autoModeFrom: "none",
  initiativePlanningThreadId: null,
  markedPlanned: false,
  hasPlanningThread: false,
  planConfirmed: false,
  filesToChange: [],
  estimatedTokens: null,
  definitionOfDone: [],
  definitionOfDoneConfirmed: false,
  commitMessage: "",
  commitMessageWritten: false,
  commitMessagePublishedAt: null,
  pipelineId: null,
  proposedPipeline: null,
  blockedBy: [],
  originIdeaId: null,
  engineOverride: null,
  initiativeEngineOverride: null,
  peopleEngineSettings: [],
  initiativeId: null,
  madeFor: null,
  resolvesTaskId: null,
  targetBranch: null,
  publishBranch: null,
  projectMoves: [],
  createdBy: { kind: "user", user: null },
  createdAt: "2026-10-28T10:00:00.000Z",
  archivedAt: null,
  endedAt: null,
  pullRequestEnd: null,
  kind: "feature",
  causedBy: null,
  foundInVersion: null,
  foundWhileWorkingOn: null,
  dropReason: null,
};

const CHOICES: TargetBranchChoices = {
  baseBranch: "main",
  lockedByInitiative: false,
  branches: [
    { name: "main", localOnly: false, isInitiativeBranch: false },
    { name: "release/2", localOnly: true, isInitiativeBranch: false },
  ],
  fetchProblem: null,
};

let page: HTMLElement | undefined;

afterEach(() => {
  page?.remove();
});

const INITIATIVE_ID = "00000000-0000-4000-8000-0000000000aa";

function sectionOf(task: Task, choices: TargetBranchChoices): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(taskQueries.targetBranches(task.id).queryKey, choices);
  queryClient.setQueryData(projectQueries.list().queryKey, [
    { id: "firmware", baseBranch: "main" } as Project,
  ]);
  queryClient.setQueryData(initiativeQueries.one(INITIATIVE_ID).queryKey, {
    id: INITIATIVE_ID,
    pipelines: [{ projectId: "firmware", pipelineId: "full" }],
    branches: [
      { projectId: "firmware", branch: "initiative/usage", madeAt: "2026-11-12T08:00:00.000Z" },
    ],
  } as Initiative);
  page = document.createElement("div");
  document.body.append(page);
  act(() =>
    createRoot(page as HTMLElement).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <TargetBranchSection task={task} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return page;
}

describe("TargetBranchSection", () => {
  it("shows the base branch by default, with Change before the Task starts", () => {
    const section = sectionOf(TASK, CHOICES);

    expect(section.textContent).toContain("Publishes into");
    expect(section.textContent).toContain("main");
    expect(section.textContent).toContain("Change");
  });

  it("shows the Target branch the Task has", () => {
    const section = sectionOf({ ...TASK, targetBranch: "release/2" }, CHOICES);

    expect(section.textContent).toContain("release/2");
  });

  it("is read-only where the Initiative decides, saying so", () => {
    const section = sectionOf(
      { ...TASK, initiativeId: INITIATIVE_ID },
      {
        ...CHOICES,
        lockedByInitiative: true,
        branches: [{ name: "initiative/usage", localOnly: false, isInitiativeBranch: true }],
      },
    );

    expect(section.textContent).toContain("initiative/usage");
    expect(section.textContent).toContain("The Initiative decides it.");
    expect(section.textContent).not.toContain("Change");
  });

  it("shows the base branch by name once the Task has started, without listing the branches", () => {
    const section = sectionOf({ ...TASK, state: "in-progress" }, CHOICES);

    expect(section.textContent).toContain("main");
    expect(section.textContent).not.toContain("The base branch");
  });

  it("offers no Change once the Task has started", () => {
    const section = sectionOf(
      { ...TASK, state: "in-progress", targetBranch: "release/2" },
      CHOICES,
    );

    expect(section.textContent).toContain("release/2");
    expect(section.textContent).not.toContain("Change");
  });

  it("lists the branches to pick, marking one only on this workstation", () => {
    const section = sectionOf({ ...TASK, targetBranch: "release/2" }, CHOICES);

    act(() => {
      [...section.querySelectorAll("button")]
        .find((button) => button.textContent?.startsWith("Change"))
        ?.click();
    });

    expect(section.textContent).toContain("Only on this workstation");
  });
});
