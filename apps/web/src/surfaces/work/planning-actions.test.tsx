import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { ConversationTab, Readiness, Role, Task, TaskSummary } from "@the-office/contracts";
import { act, Fragment, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { threadQueries } from "../../api/conversations.ts";
import { dutyQueries, roleQueries } from "../../api/people.ts";
import { autoModeQuery, taskQueries } from "../../api/work.ts";
import { aDuty } from "../../shell/duties.fixtures.ts";
import { ToastProvider } from "../../shell/toasts.tsx";
import {
  MakeAPlan,
  PlanOnCardButton,
  planningNoteWords,
  usePlanningActions,
} from "./planning-actions.tsx";
import { RecordActionButton } from "./record-actions.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK: Task = {
  id: "6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  title: "Remember the sort",
  description: "",
  projectId: "admin-panel",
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
  createdAt: "2026-11-10T10:00:00.000Z",
  archivedAt: null,
  endedAt: null,
  pullRequestEnd: null,
  kind: "feature",
  causedBy: null,
  foundInVersion: null,
  foundWhileWorkingOn: null,
  dropReason: null,
};

const PLANNER = { key: "planner", letGoAt: null, card: { name: "Angela" } } as unknown as Role;

/**
 * Renders `actions` with the Planner hired and the remembered auto mode as given, and the Task's
 * "Before Ready" checklist when given.
 */
function rendered(
  actions: ReactNode,
  rememberedAutoMode: boolean,
  readiness?: Readiness,
): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  if (readiness) {
    queryClient.setQueryData(taskQueries.readiness(TASK.id).queryKey, readiness);
    // A card's Task, a summary, finds its own in the board's list.
    queryClient.setQueryData(taskQueries.readinessOnTheBoard().queryKey, [
      { taskId: TASK.id, ...readiness },
    ]);
  }
  queryClient.setQueryData(roleQueries.list().queryKey, [PLANNER]);
  queryClient.setQueryData(dutyQueries.list().queryKey, [aDuty("plans", "planner")]);
  queryClient.setQueryData(autoModeQuery().queryKey, { autoMode: rememberedAutoMode });
  const page = document.createElement("div");
  document.body.append(page);
  act(() =>
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{actions}</ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return page;
}

function autoModeSwitch(page: HTMLElement): HTMLElement | null {
  return page.querySelector('[role="switch"]');
}

/** Clicks the button whose words start with `name`, then lets the request go out. */
async function press(page: HTMLElement, name: string): Promise<void> {
  const button = [...page.querySelectorAll("button")].find((found) =>
    (found.getAttribute("aria-label") ?? found.textContent).startsWith(name),
  );
  await act(async () => {
    button?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

function stubMakeAPlan() {
  const fetched = vi.fn<typeof fetch>(() =>
    Promise.resolve(Response.json({ ...TASK, state: "planning" })),
  );
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

const start = (task: Task, remembered: boolean) => {
  document.body.replaceChildren();
  return autoModeSwitch(rendered(<MakeAPlan task={task} />, remembered))?.ariaChecked;
};

describe("Make a plan", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("starts its Auto mode switch at the remembered default", () => {
    expect(autoModeSwitch(rendered(<MakeAPlan task={TASK} />, true))?.ariaChecked).toBe("true");
    document.body.replaceChildren();
    expect(autoModeSwitch(rendered(<MakeAPlan task={TASK} />, false))?.ariaChecked).toBe("false");
  });

  it("sends the switch's choice with the request", async () => {
    const fetched = stubMakeAPlan();
    const page = rendered(<MakeAPlan task={TASK} />, false);

    act(() => autoModeSwitch(page)?.click());
    await press(page, "Make a plan");

    const [url, request] = fetched.mock.calls[0] ?? [];
    expect(url).toBe(`/api/tasks/${TASK.id}/make-a-plan`);
    expect(request?.body).toBe(JSON.stringify({ autoMode: true }));
  });

  it("says a Task planning in auto mode won't wait for the user's Confirm", () => {
    const planning: Task = { ...TASK, state: "planning" };

    expect(planningNoteWords(planning, "Angela")).toBe("Planning with Angela");
    expect(planningNoteWords({ ...planning, autoMode: true }, "Angela")).toBe(
      "Planning with Angela, in auto mode",
    );
  });

  it("starts at the Task's Auto mode when it has its own switch or is in an Initiative, else at the remembered default", () => {
    expect(start({ ...TASK, ownAutoMode: false, autoMode: false }, true)).toBe("false");
    expect(start({ ...TASK, ownAutoMode: true, autoMode: true }, false)).toBe("true");
    expect(
      start(
        { ...TASK, initiativeId: "9a1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c", autoMode: true },
        false,
      ),
    ).toBe("true");
    expect(
      start(
        { ...TASK, initiativeId: "9a1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c", autoMode: false },
        true,
      ),
    ).toBe("false");
    expect(start(TASK, true)).toBe("true");
  });

  it("plans from the board card in the Task's Auto mode, which its tooltip names", async () => {
    const fetched = stubMakeAPlan();
    const task = { ...TASK, autoMode: true, ownAutoMode: true, autoModeFrom: "task" as const };
    const page = rendered(<PlanOnCardButton task={task} />, false);

    await press(page, "Plan");

    expect(fetched.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ autoMode: true }));
  });
});

/**
 * The Task's planning actions as its page's head shows them, or its board card for a summary,
 * with the window an action opens.
 */
function PlanningActions({ task }: { readonly task: Task | TaskSummary }): ReactNode {
  return usePlanningActions(task).map((action) => (
    <Fragment key={action.key}>
      <RecordActionButton action={action} />
      {action.dialog}
    </Fragment>
  ));
}

/** A checklist with every line met but those named. */
function readinessWith(...unmet: Readiness["lines"][number]["part"][]): Readiness {
  const parts = ["plan", "definition-of-done", "pipeline", "decisions"] as const;
  return {
    lines: parts.map((part) => ({ part, label: part, met: !unmet.includes(part), problems: [] })),
  };
}

function markReadyButton(page: HTMLElement): HTMLButtonElement | undefined {
  return [...page.querySelectorAll("button")].find(
    // A button's text is followed by its spinner's style.
    (found) =>
      found.textContent.startsWith("Mark Ready") &&
      !found.textContent.startsWith("Mark Ready anyway"),
  );
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[role="dialog"]');
}

/** Clicks the window's button with these words, then lets the request go out. */
async function pressInDialog(name: string): Promise<void> {
  const button = [...(dialog()?.querySelectorAll("button") ?? [])].find(
    // A button's text is followed by its spinner's style.
    (found) => found.textContent.startsWith(name),
  );
  await act(async () => {
    button?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

function stubMarkReady() {
  const fetched = vi.fn<typeof fetch>(() =>
    Promise.resolve(Response.json({ ...TASK, state: "ready" })),
  );
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

function markReadyCalls(fetched: ReturnType<typeof stubMarkReady>) {
  return fetched.mock.calls.filter(([url]) => url === `/api/tasks/${TASK.id}/ready`);
}

describe("Mark Ready", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const planning: Task = { ...TASK, state: "planning" };

  it("marks Ready at once when every line of Before Ready is met", async () => {
    const fetched = stubMarkReady();
    const page = rendered(<PlanningActions task={planning} />, false, readinessWith());

    await press(page, "Mark Ready");

    expect(dialog()).toBeNull();
    expect(markReadyCalls(fetched)[0]?.[1]?.body).toBe(JSON.stringify({}));
  });

  it("asks first, naming what isn't written or confirmed, when the Plan or the Definition of Done isn't confirmed", async () => {
    const fetched = stubMarkReady();
    const page = rendered(
      <PlanningActions
        task={{ ...planning, plan: "", definitionOfDone: ["The sort is remembered"] }}
      />,
      false,
      readinessWith("plan", "definition-of-done"),
    );

    await press(page, "Mark Ready");

    expect(dialog()?.textContent).toContain(
      "The Plan isn't written. The Definition of Done isn't confirmed.",
    );
    expect(markReadyCalls(fetched)).toHaveLength(0);
  });

  it("confirms the Plan and the Definition of Done as they stand with Mark Ready anyway", async () => {
    const fetched = stubMarkReady();
    const page = rendered(
      <PlanningActions task={{ ...planning, plan: "Keep the sort" }} />,
      false,
      readinessWith("plan"),
    );

    await press(page, "Mark Ready");
    expect(dialog()?.textContent).toContain("The Plan isn't confirmed.");
    expect(dialog()?.textContent).not.toContain("Definition of Done isn't");
    await pressInDialog("Mark Ready anyway");

    expect(markReadyCalls(fetched)[0]?.[1]?.body).toBe(
      JSON.stringify({ confirmPlanAndDefinitionOfDone: true }),
    );
    expect(dialog()).toBeNull();
  });

  it("reads a board card's Task whole only once Mark Ready asks first", async () => {
    const { plan: _plan, definitionOfDone: _definitionOfDone, ...summary } = planning;
    const fetched = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ ...planning, plan: "Keep the sort" })),
    );
    vi.stubGlobal("fetch", fetched);
    const page = rendered(
      <PlanningActions task={summary} />,
      false,
      readinessWith("plan", "definition-of-done"),
    );
    const wholeReads = () => fetched.mock.calls.filter(([url]) => url === `/api/tasks/${TASK.id}`);
    expect(wholeReads()).toHaveLength(0);

    await press(page, "Mark Ready");
    await act(() => new Promise((resolve) => setTimeout(resolve)));

    expect(wholeReads()).toHaveLength(1);
    expect(dialog()?.textContent).toContain(
      "The Plan isn't confirmed. The Definition of Done isn't written.",
    );
  });

  it("changes nothing when the window is closed", async () => {
    const fetched = stubMarkReady();
    const page = rendered(
      <PlanningActions task={planning} />,
      false,
      readinessWith("definition-of-done"),
    );

    await press(page, "Mark Ready");
    expect(dialog()?.textContent).toContain("The Definition of Done isn't written.");
    await pressInDialog("Close");

    expect(dialog()).toBeNull();
    expect(markReadyCalls(fetched)).toHaveLength(0);
  });

  it("is offered in Backlog once a Pipeline is chosen and no Decision is open, the Plan unconfirmed", () => {
    const page = rendered(<PlanningActions task={TASK} />, false, readinessWith("plan"));

    expect(markReadyButton(page)?.disabled).toBe(false);
  });

  it("is disabled in Planning, and not offered in Backlog, without a Pipeline or with a Decision open", () => {
    for (const unmet of ["pipeline", "decisions"] as const) {
      const inPlanning = rendered(<PlanningActions task={planning} />, false, readinessWith(unmet));
      expect(markReadyButton(inPlanning)?.disabled).toBe(true);
      document.body.replaceChildren();
      const inBacklog = rendered(<PlanningActions task={TASK} />, false, readinessWith(unmet));
      expect(markReadyButton(inBacklog)).toBeUndefined();
      document.body.replaceChildren();
    }
  });
});

const PLANNERS_THREAD = "8a7b6c5d-4e3f-4a1b-9c0d-1e2f3a4b5c6d";

function plannersTab(threadId: string | null): ConversationTab {
  return {
    roleKey: "planner",
    threadId,
    stageRunning: false,
    consultations: [],
    planningThreadElsewhere: null,
  };
}

/**
 * The Task's planning actions on its page, in a router, with its "Before Ready" checklist met but
 * for the Plan and the Planner's tab as given.
 */
async function onTaskPage(
  task: Task,
  plannersThread: string | null,
): Promise<{ page: HTMLElement; location: () => string }> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(taskQueries.readiness(task.id).queryKey, readinessWith("plan"));
  queryClient.setQueryData(roleQueries.list().queryKey, [PLANNER]);
  queryClient.setQueryData(dutyQueries.list().queryKey, [aDuty("plans", "planner")]);
  queryClient.setQueryData(autoModeQuery().queryKey, { autoMode: false });
  queryClient.setQueryData(threadQueries.conversationOnTask(task.id).queryKey, {
    tabs: [plannersTab(plannersThread)],
  });
  const root = createRootRoute({
    component: () => (
      <>
        <PlanningActions task={task} />
        <Outlet />
      </>
    ),
  });
  const taskPage = createRoute({ getParentRoute: () => root, path: "/tasks/$taskId" });
  const router = createRouter({
    routeTree: root.addChildren([taskPage]),
    history: createMemoryHistory({ initialEntries: [`/tasks/${task.id}`] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  return { page, location: () => router.state.location.href };
}

function buttonNamed(page: HTMLElement, name: string): HTMLButtonElement | undefined {
  return [...page.querySelectorAll("button")].find((found) =>
    (found.getAttribute("aria-label") ?? found.textContent).startsWith(name),
  );
}

describe("Plan with the Planner", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("opens the Planner's planning Thread and shows the Planner's tab, the Task still in Backlog with Mark Ready", async () => {
    const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(TASK)));
    vi.stubGlobal("fetch", fetched);
    const { page, location } = await onTaskPage(TASK, null);

    await press(page, "Plan with Angela");

    const [url, request] = fetched.mock.calls[0] ?? [];
    expect(url).toBe(`/api/tasks/${TASK.id}/planning`);
    expect(request?.method).toBe("POST");
    expect(location()).toContain("taskThread=planner");
    expect(buttonNamed(page, "Plan with Angela")).toBeDefined();
    expect(markReadyButton(page)?.disabled).toBe(false);
    expect(document.body.textContent).not.toContain("is in Planning");
  });

  it("only shows the Planner's tab once the planning Thread is open", async () => {
    const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(TASK)));
    vi.stubGlobal("fetch", fetched);
    const { page, location } = await onTaskPage(TASK, PLANNERS_THREAD);

    await press(page, "Plan with Angela");

    expect(fetched.mock.calls.filter(([url]) => String(url).endsWith("/planning"))).toHaveLength(0);
    expect(location()).toContain("taskThread=planner");
  });
});

describe("Back to Backlog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const planning: Task = { ...TASK, state: "planning", plan: "Keep the sort" };

  it.each<[string, Partial<Task>, boolean]>([
    ["a Task in Planning", { state: "planning" }, true],
    ["a Ready Task", { state: "ready" }, true],
    ["a Ready Task The Office made", { state: "ready", madeFor: "publishing" }, false],
    ["a Task in Backlog", { state: "backlog" }, false],
    ["a started Task", { state: "in-progress" }, false],
  ])("in the hold zone on %s with %o: offered is %s", (_, changes, offered) => {
    const actions: string[] = [];
    function Keys({ task }: { readonly task: Task }): ReactNode {
      actions.push(
        ...usePlanningActions(task)
          .filter(({ zone }) => zone === "hold")
          .map(({ key }) => key),
      );
      return null;
    }

    rendered(<Keys task={{ ...TASK, ...changes }} />, false, readinessWith());

    expect(actions.includes("back-to-backlog")).toBe(offered);
  });

  it("moves the Task back to Backlog and says its Plan and Definition of Done are kept, not confirmed", async () => {
    const fetched = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ ...planning, state: "backlog" })),
    );
    vi.stubGlobal("fetch", fetched);
    const page = rendered(<PlanningActions task={planning} />, false, readinessWith());

    await press(page, "Back to Backlog");

    const [url, request] =
      fetched.mock.calls.find(([called]) => String(called).endsWith("/back-to-backlog")) ?? [];
    expect(url).toBe(`/api/tasks/${TASK.id}/back-to-backlog`);
    expect(request?.method).toBe("POST");
    expect(document.body.textContent).toContain(
      "Remember the sort is back in Backlog: its Plan and Definition of Done are kept, not confirmed.",
    );
  });
});
