import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type {
  ConnectedDevice,
  EngineStandIn,
  Project,
  ProjectBranches,
  Task,
} from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deviceQueries } from "../../api/devices.ts";
import { pipelineQueries, projectPipelineQueries } from "../../api/pipelines.ts";
import { projectQueries } from "../../api/projects.ts";
import { taskQueries } from "../../api/work.ts";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import { ToastProvider } from "../../shell/toasts.tsx";
import { EngineStandInsMark, TaskPage } from "./task-page.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so the tooltip, placed by its size, never resizes.
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const FOR_WORK: EngineStandIn = {
  engineId: "work",
  engineName: "Work",
  standInId: "personal",
  standInName: "Personal",
  reason: "Work's 5-hour window would be passed; Personal had room.",
  short: "Work's window is full",
};

function aTask(fields: Partial<Task>): Task {
  return {
    id: "6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
    title: "Remember the sort",
    description: "",
    projectId: "admin-panel",
    priority: "normal",
    tags: [],
    state: "in-progress",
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
    planConfirmed: true,
    filesToChange: [],
    estimatedTokens: null,
    definitionOfDone: [],
    definitionOfDoneConfirmed: true,
    commitMessage: "Commit message",
    commitMessageWritten: false,
    commitMessagePublishedAt: null,
    pipelineId: "full",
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
    createdAt: "2026-11-11T10:00:00.000Z",
    archivedAt: null,
    endedAt: null,
    pullRequestEnd: null,
    kind: "feature",
    causedBy: null,
    foundInVersion: null,
    foundWhileWorkingOn: null,
    dropReason: null,
    ...fields,
  };
}

const roots: Root[] = [];

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function show(task: Task): HTMLElement {
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  act(() => root.render(<EngineStandInsMark task={task} />));
  return page;
}

describe("EngineStandInsMark", () => {
  it("names the Stand-in Engine a started Task works on, with why on hover", () => {
    const page = show(aTask({ engineStandIns: [FOR_WORK] }));
    expect(page.textContent).toBe("On a Stand-in Engine: Personal for Work");
    act(() => {
      page
        .querySelector(".tooltip-trigger")
        ?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(FOR_WORK.reason);
  });

  it("shows nothing for a started Task on the cascade's engines", () => {
    expect(show(aTask({ engineStandIns: [] })).textContent).toBe("");
  });

  it("shows nothing once the Task is no longer started", () => {
    expect(show(aTask({ state: "done", engineStandIns: [FOR_WORK] })).textContent).toBe("");
  });
});

/**
 * The service as the page reads it: each path that fails answers its problem, every other read
 * stays on its way, so what the test put in the cache is all that has arrived.
 */
function stubService(failing: Readonly<Record<string, string>> = {}): void {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) => {
      const path = new URL(String(input), "http://office").pathname.replace(/^\/api/, "");
      const problem = failing[path];
      if (problem === undefined) return new Promise<Response>(() => undefined);
      return Response.json({ message: problem }, { status: 500 });
    }),
  );
}

/** The Task page at the Task's address, with what has arrived already in its cache. */
async function openTaskPage(
  arrived: (queryClient: QueryClient) => void,
  search = "",
): Promise<HTMLElement> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  arrived(queryClient);
  const rootRoute = createRootRoute();
  const taskRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "tasks/$taskId",
    component: TaskPage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([taskRoute]),
    history: createMemoryHistory({ initialEntries: [`/tasks/${TASK.id}${search}`] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <PageHeadingProvider setPageHeading={() => undefined}>
            <RouterProvider router={router} />
          </PageHeadingProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  return page;
}

const TASK = aTask({});

function taskAndPipelinesArrived(queryClient: QueryClient): void {
  queryClient.setQueryData(taskQueries.one(TASK.id).queryKey, TASK);
  queryClient.setQueryData(pipelineQueries.list().queryKey, []);
  queryClient.setQueryData(projectPipelineQueries.every().queryKey, []);
}

/** What each loader says to screen readers. */
function loadersIn(page: HTMLElement): (string | null)[] {
  return [...page.querySelectorAll('[role="status"] > .visually-hidden')].map(
    ({ textContent }) => textContent,
  );
}

/** What each block whose read failed says: the design system's Alert is a status too. */
function problemsIn(page: HTMLElement): (string | null)[] {
  return [...page.querySelectorAll('[role="status"]:not(.block-loader)')].map(
    ({ textContent }) => textContent,
  );
}

/** Waits for the reads that fail to answer and the page to show it. */
async function settled(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("the Task page while it loads", () => {
  it("shows its frame, with the rail, the record and the conversation loading, until the Task arrives", async () => {
    stubService();

    const page = await openTaskPage(() => undefined);

    expect(loadersIn(page)).toEqual([
      "Loading the Pipeline…",
      "Loading the Task…",
      "Loading the conversation…",
    ]);
    expect(page.querySelector(".task-head-loader")).not.toBeNull();
    expect(
      page.querySelector(".task-columns .task-record-column .block-loader.text"),
    ).not.toBeNull();
    expect(
      page.querySelector(".task-columns .task-conversation .block-loader.turns"),
    ).not.toBeNull();
  });

  it("keeps the rail's and the conversation's loaders once the Task arrives, until their own reads do", async () => {
    stubService();

    const page = await openTaskPage(taskAndPipelinesArrived);

    expect(page.querySelector(".task-head h2")?.textContent).toBe(TASK.title);
    expect(page.querySelector(".task-head-loader")).toBeNull();
    expect(loadersIn(page)).toEqual(["Loading the Pipeline…", "Loading the conversation…"]);
  });

  it("shows the problem of a read that failed in its block's place", async () => {
    stubService({
      [`/tasks/${TASK.id}/stages`]: "The Stages can't be read",
      [`/tasks/${TASK.id}/conversation`]: "The conversation can't be read",
    });

    const page = await openTaskPage(taskAndPipelinesArrived);
    await settled();

    const problems = problemsIn(page);
    expect(problems).toContain("The Stages can't be read");
    expect(problems).toContain("The conversation can't be read");
    expect(loadersIn(page)).not.toContain("Loading the Pipeline…");
    expect(loadersIn(page)).not.toContain("Loading the conversation…");
  });

  it("shows the Pipelines' problem in the rail's place when they fail before the Task arrives", async () => {
    stubService({ "/pipelines": "The Pipelines can't be read" });

    const page = await openTaskPage(() => undefined);
    await settled();

    const problems = problemsIn(page);
    expect(problems).toEqual(["The Pipelines can't be read"]);
    expect(loadersIn(page)).toEqual(["Loading the Task…", "Loading the conversation…"]);
  });
});

describe("the Task page of a Routine's Task", () => {
  it("names the run in the facts line, linking to the Routine", async () => {
    stubService();
    const routineId = "00000000-0000-4000-8000-000000000001";
    const routineRun = {
      routineId,
      title: "Update the dependencies",
      number: 12,
      publishing: "waits-for-you" as const,
    };

    const page = await openTaskPage((queryClient) => {
      taskAndPipelinesArrived(queryClient);
      queryClient.setQueryData(taskQueries.one(TASK.id).queryKey, aTask({ routineRun }));
    });

    const link = [...page.querySelectorAll(".task-head-meta a")].find(
      ({ textContent }) => textContent === "Routine · run 12",
    );
    expect(link?.getAttribute("href")).toBe(`/projects/admin-panel/routines/${routineId}`);
  });
});

describe("the Task page of a Task made from a try", () => {
  const EXPERIMENT_ID = "00000000-0000-4000-8000-000000000002";

  it.each([
    [EXPERIMENT_ID, `/work/experiments/${EXPERIMENT_ID}/tries/9`],
    [null, undefined],
  ])("names the try, linking to it while its Experiment is there", async (experimentId, href) => {
    stubService();
    const fromTry = { experimentId, experimentTitle: "Faster unit tests", number: 9 };

    const page = await openTaskPage((queryClient) => {
      taskAndPipelinesArrived(queryClient);
      queryClient.setQueryData(taskQueries.one(TASK.id).queryKey, aTask({ fromTry }));
    });

    const mark = [...page.querySelectorAll(".task-head-meta > *")].find(
      ({ textContent }) => textContent === "From the Experiment Faster unit tests, try 9",
    );
    expect(mark).toBeDefined();
    expect(mark?.querySelector("a")?.getAttribute("href")).toBe(href);
  });
});

describe("the Task page of an Off-board Task", () => {
  it("badges it by its Kind and says why it isn't on the Work board, linking to its Project's page", async () => {
    stubService();
    const onboard = aTask({ title: "Onboard", madeFor: "onboard", kind: "chore" });

    const page = await openTaskPage((queryClient) => {
      taskAndPipelinesArrived(queryClient);
      queryClient.setQueryData(taskQueries.one(TASK.id).queryKey, onboard);
    });

    expect(page.querySelector(".task-head-meta")?.textContent).toMatch(/^Off-board TaskChore/);
    const note = [...page.querySelectorAll(".task-head-note")].find(({ textContent }) =>
      textContent?.startsWith("The Office started this Off-board Task at once"),
    );
    expect(note?.querySelector("a")?.getAttribute("href")).toBe("/projects/admin-panel");
  });

  it("shows neither on any other Task", async () => {
    stubService();

    const page = await openTaskPage(taskAndPipelinesArrived);

    expect(page.textContent).not.toContain("Off-board Task");
  });
});

describe("the Task page's head", () => {
  const branches: ProjectBranches = {
    baseBranch: { name: "main", kind: "local", commit: "abc" },
    branches: [{ name: `office/${TASK.id}`, kind: "local", commit: "def" }],
    fetchProblem: null,
  };
  const withBranch = (queryClient: QueryClient): void => {
    taskAndPipelinesArrived(queryClient);
    queryClient.setQueryData(
      projectQueries.branches(TASK.projectId, { fetch: false }).queryKey,
      branches,
    );
  };

  it("shows its Go to icons, with More listing no Go to heading", async () => {
    stubService();

    const page = await openTaskPage(withBranch);

    expect(page.querySelector('.task-head [aria-label="Browse files"]')).not.toBeNull();
    act(() => page.querySelector<HTMLElement>('button[aria-label^="More for"]')?.click());
    expect(document.body.textContent).not.toContain("Go to");
  });

  it("shows no Go to icon on a phone, where More lists them under Go to", async () => {
    stubService();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));

    const page = await openTaskPage(withBranch);

    expect(page.querySelector('.task-head [aria-label="Browse files"]')).toBeNull();
    act(() => page.querySelector<HTMLElement>('button[aria-label^="More for"]')?.click());
    const sheet = document.querySelector('[role="dialog"]');
    expect(sheet?.textContent).toContain("Go to");
    expect(sheet?.textContent).toContain("Browse files");
  });
});

function projectArrived(runEnvironment: Project["runEnvironment"]) {
  return (queryClient: QueryClient): void => {
    taskAndPipelinesArrived(queryClient);
    const project = {
      id: TASK.projectId,
      name: "Admin panel",
      runEnvironment,
      features: { "connected-devices": true },
    } as Project;
    queryClient.setQueryData(projectQueries.one(TASK.projectId).queryKey, project);
    queryClient.setQueryData(deviceQueries.ofTask(TASK.id).queryKey, {
      devices: [
        { id: "d1", kind: "android-usb", state: "connected" },
        { id: "d2", kind: "android-usb", state: "disconnected" },
      ] as ConnectedDevice[],
    });
    queryClient.setQueryData(taskQueries.history(TASK.id).queryKey, []);
  };
}

function recordTabsIn(page: HTMLElement): (string | null)[] {
  return [...page.querySelectorAll('.task-record-tabs [role="tab"]')].map(
    ({ textContent }) => textContent,
  );
}

describe("the Task page's record tabs", () => {
  it("ends with Devices, counting those not Disconnected, and History", async () => {
    stubService();

    const page = await openTaskPage(projectArrived("on"));

    expect(recordTabsIn(page)).toEqual([
      "Overview",
      "Changes",
      "Attachments",
      "Engine",
      "Devices1",
      "History",
    ]);
    expect(page.querySelector('section[aria-label="Devices"]')).toBeNull();
    expect(page.querySelector('section[aria-label="History"]')).toBeNull();
  });

  it("shows the History in its tab", async () => {
    stubService();

    const page = await openTaskPage(projectArrived("on"), "?recordTab=history");

    expect(page.querySelector('section[aria-label="History"]')?.textContent).toContain(
      "Nothing has changed yet.",
    );
  });

  it("has no Devices tab while the Run environment is Off, and shows Overview at its address", async () => {
    stubService();

    const page = await openTaskPage(projectArrived("off"), "?recordTab=devices");

    expect(recordTabsIn(page)).toEqual(["Overview", "Changes", "Attachments", "Engine", "History"]);
    expect(page.querySelector('section[aria-label="Record"]')).not.toBeNull();
  });
});
