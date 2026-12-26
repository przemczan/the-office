import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Initiative, Project, TargetBranchChoices, Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectQueries } from "../../api/projects.ts";
import { initiativeQueries, taskQueries } from "../../api/work.ts";
import {
  buttonNamed,
  closePage,
  heldAnswer,
  openPage,
  stubService,
  until,
  type Answer,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { ToastProvider } from "../../shell/toasts.tsx";
import { TargetBranchSection } from "./target-branch-section.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so the picker's list never resizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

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
  routineRun: null,
  fromTry: null,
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
  vi.unstubAllGlobals();
});

const INITIATIVE_ID = "00000000-0000-4000-8000-0000000000aa";

function sectionOf(task: Task, choices: TargetBranchChoices): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(taskQueries.targetBranches(task.id, { fetch: false }).queryKey, choices);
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
    stubService({});
    const section = sectionOf({ ...TASK, targetBranch: "release/2" }, CHOICES);

    act(() => {
      [...section.querySelectorAll("button")]
        .find((button) => button.textContent?.startsWith("Change"))
        ?.click();
    });

    expect(section.textContent).toContain("Only on this workstation");
  });
});

const KNOWN_PATH = `GET /api/tasks/${TASK.id}/target-branches`;
const FETCHED_PATH = `${KNOWN_PATH}?fetch=1`;
const FETCHED: TargetBranchChoices = {
  ...CHOICES,
  branches: [
    ...CHOICES.branches,
    { name: "just-pushed", localOnly: false, isInitiativeBranch: false },
  ],
};

function press(section: HTMLElement, name: string): void {
  act(() => buttonNamed(section, name)?.click());
}

function box(section: HTMLElement): HTMLInputElement {
  const found = section.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (!found) throw new Error("The picker isn't open.");
  return found;
}

/** The names listed under the open picker. */
function offered(): string[] {
  return [...document.querySelectorAll('[role="option"]')].map(
    ({ id }) => document.getElementById(`${id}-label`)?.textContent ?? "",
  );
}

const never = (): Promise<Answer> => new Promise(() => {});

function choose(section: HTMLElement, name: string): void {
  act(() => box(section).click());
  act(() =>
    document.querySelectorAll<HTMLElement>('[role="option"]')[offered().indexOf(name)]?.click(),
  );
}

describe("the Target branch picker while the remote is fetched", () => {
  afterEach(() => closePage());

  let sent: Sent[] = [];
  let queryClient: QueryClient;

  /** The section on a page, the service answering `fetch` when the remote is to be fetched. */
  async function openSection(
    fetch: () => Answer | Promise<Answer>,
    known = CHOICES,
  ): Promise<HTMLElement> {
    sent = stubService({
      "GET /api/projects": () => ({ status: 200, body: [] }),
      [KNOWN_PATH]: () => ({ status: 200, body: known }),
      [FETCHED_PATH]: fetch,
    });
    const opened = await openPage("/", { "/": () => <TargetBranchSection task={TASK} /> });
    queryClient = opened.queryClient;
    await until(() => expect(buttonNamed(opened.page, "Change")).toBeDefined());
    return opened.page;
  }

  const requestsOf = (path: string): number =>
    sent.filter(({ request }) => request === path).length;

  /** What a Task event does: every query of the Tasks is read again. */
  async function taskEvent(): Promise<void> {
    const before = requestsOf(KNOWN_PATH);
    await act(() => queryClient.invalidateQueries(taskQueries.list()));
    expect(requestsOf(KNOWN_PATH)).toBe(before + 1);
  }

  it("offers the known branches at once under a fetch that never ends, fetched only once opened", async () => {
    const section = await openSection(never);
    expect(requestsOf(FETCHED_PATH)).toBe(0);

    press(section, "Change");

    expect(section.textContent).toContain("Fetching branches…");
    choose(section, "release/2");
    expect(box(section).value).toBe("release/2");
    expect(buttonNamed(section, "Save")?.disabled).toBe(false);
    expect(requestsOf(FETCHED_PATH)).toBe(1);
  });

  it("adds the branches the fetch found, keeping the user's choice", async () => {
    const fetching = heldAnswer();
    const section = await openSection(() => fetching.promise);
    press(section, "Change");
    choose(section, "release/2");

    act(() => fetching.resolve({ status: 200, body: FETCHED }));
    await until(() => expect(section.textContent).not.toContain("Fetching branches…"));

    expect(box(section).value).toBe("release/2");
    act(() => box(section).click());
    expect(offered()).toEqual(["main", "release/2", "just-pushed"]);
  });

  it("keeps a choice shown when the fetch finds its branch gone", async () => {
    const fetching = heldAnswer();
    const section = await openSection(() => fetching.promise);
    press(section, "Change");
    choose(section, "release/2");

    act(() =>
      fetching.resolve({
        status: 200,
        body: { ...CHOICES, branches: CHOICES.branches.slice(0, 1) },
      }),
    );
    await until(() => expect(section.textContent).not.toContain("Fetching branches…"));

    expect(box(section).value).toBe("release/2");
  });

  it("says why the remote couldn't be fetched, its known branches still offered", async () => {
    const section = await openSection(() => ({
      status: 200,
      body: { ...CHOICES, fetchProblem: "The remote didn't answer." },
    }));
    press(section, "Change");
    await until(() => expect(section.textContent).toContain("The remote didn't answer."));

    choose(section, "release/2");
    expect(buttonNamed(section, "Save")?.disabled).toBe(false);
  });

  it("says so when the request to fetch fails, its known branches still offered", async () => {
    const section = await openSection(() => ({ status: 500, body: { message: "It broke." } }));
    press(section, "Change");
    await until(() => expect(section.textContent).toContain("The branches can't be fetched"));

    choose(section, "release/2");
    expect(buttonNamed(section, "Save")?.disabled).toBe(false);
  });

  it("fetches once each time it opens, never on a Task event", async () => {
    const section = await openSection(() => ({ status: 200, body: FETCHED }));
    await taskEvent();
    expect(requestsOf(FETCHED_PATH)).toBe(0);

    press(section, "Change");
    await until(() => expect(requestsOf(FETCHED_PATH)).toBe(1));
    await until(() => expect(section.textContent).not.toContain("Fetching branches…"));
    await taskEvent();
    expect(requestsOf(FETCHED_PATH)).toBe(1);

    press(section, "Cancel");
    await until(() => expect(section.querySelector('input[role="combobox"]')).toBeNull());
    await taskEvent();
    expect(requestsOf(FETCHED_PATH)).toBe(1);

    press(section, "Change");
    await until(() => expect(requestsOf(FETCHED_PATH)).toBe(2));
  });
});
