import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { Initiative, Role, Task, Thread } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { threadQueries } from "../../api/conversations.ts";
import { dutyQueries, roleQueries } from "../../api/people.ts";
import { autoModeQuery } from "../../api/work.ts";
import { aDuty } from "../../shell/duties.fixtures.ts";
import { ToastProvider } from "../../shell/toasts.tsx";
import { usePlanTheInitiativeAction } from "./initiative-actions.tsx";
import {
  PLANNING_STEP_WORDS,
  canPlanInitiative,
  planningProgressWords,
  planningStepOf,
  stillPlanningReason,
} from "./initiative-planning-words.ts";
import { ControlBar } from "./record-actions.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** The action as the head's row shows it, in the control bar, a split button with its Auto mode choice. */
function PlanTheInitiative({
  initiative,
  initiativeTasks,
}: {
  readonly initiative: Initiative;
  readonly initiativeTasks: readonly Task[];
}): ReactNode {
  const action = usePlanTheInitiativeAction(initiative, initiativeTasks);
  return (
    action && <ControlBar words={{ lead: "Active.", icon: "circle-dot" }} actions={[action]} />
  );
}

const INITIATIVE: Initiative = {
  id: "3f0c2b1a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  name: "Usage exports",
  outcome: "Usage can be exported.",
  state: "active",
  originIdeaId: "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  projectIds: ["admin-panel"],
  createdBy: { kind: "user", user: null },
  createdAt: "2026-11-10T09:00:00.000Z",
  endedAt: null,
  archivedAt: null,
  pausedAt: null,
  planningThreadId: null,
  autoMode: false,
  pipelines: [],
  shortName: null,
  engineOverride: null,
  branches: [],
};

const PLANNING_THREAD = "8a7b6c5d-4e3f-4a1b-9c0d-1e2f3a4b5c6d";

function aTask(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    title: `Task ${id}`,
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
    initiativeId: INITIATIVE.id,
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
    ...fields,
  };
}

const PLANNER = { key: "planner", letGoAt: null, card: { name: "Angela" } } as unknown as Role;

/**
 * The action on the Initiative's page, and where that page is now: its search names the Thread
 * the Initiative's conversation shows.
 */
async function rendered(
  tasks: readonly Task[],
  initiativeAutoMode: boolean,
  initiative: Initiative = INITIATIVE,
  initiativeThreads: readonly Pick<Thread, "id" | "state">[] = [],
): Promise<{ page: HTMLElement; location: () => string }> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(threadQueries.onInitiative(INITIATIVE.id).queryKey, [
    ...initiativeThreads,
  ] as Thread[]);
  queryClient.setQueryData(roleQueries.list().queryKey, [PLANNER]);
  queryClient.setQueryData(dutyQueries.list().queryKey, [aDuty("plans", "planner")]);
  queryClient.setQueryData(autoModeQuery().queryKey, { autoMode: !initiativeAutoMode });
  const root = createRootRoute({
    component: () => (
      <>
        <PlanTheInitiative
          initiative={{ ...initiative, autoMode: initiativeAutoMode }}
          initiativeTasks={tasks}
        />
        <Outlet />
      </>
    ),
  });
  const initiativePage = createRoute({
    getParentRoute: () => root,
    path: "/work/initiatives/$initiativeId",
  });
  const router = createRouter({
    routeTree: root.addChildren([initiativePage]),
    history: createMemoryHistory({ initialEntries: [`/work/initiatives/${INITIATIVE.id}`] }),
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

function autoTag(page: HTMLElement): string | undefined {
  return page.querySelector(".action-tag")?.textContent;
}

async function chooseAutoMode(page: HTMLElement, choice: "On" | "Off"): Promise<void> {
  await act(async () => {
    page
      .querySelector<HTMLElement>('button[aria-label="More ways to plan the initiative"]')
      ?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
  await act(async () => {
    [...document.querySelectorAll<HTMLElement>('[role="menu"] button')]
      .find(({ textContent }) => textContent === choice)
      ?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

function planButton(page: HTMLElement): HTMLButtonElement | undefined {
  return [...page.querySelectorAll("button")].find((button) =>
    button.textContent.startsWith("Plan the Initiative"),
  );
}

describe("Plan the Initiative", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("starts its Auto mode at the Initiative's switch, not the remembered default, tagged Auto while on", async () => {
    const { page: on } = await rendered([aTask("a")], true);
    expect(autoTag(on)).toBe("Auto");
    await act(async () => {
      on.querySelector<HTMLElement>(
        'button[aria-label="More ways to plan the initiative"]',
      )?.click();
      await new Promise((resolve) => setTimeout(resolve));
    });
    expect(document.body.textContent).toContain("Auto mode");
    const current = [...document.querySelectorAll('[role="menu"] button')].filter(
      (item) => item.querySelector("svg") !== null,
    );
    expect(current.map(({ textContent }) => textContent)).toEqual(["On"]);
    document.body.replaceChildren();
    expect(autoTag((await rendered([aTask("a")], false)).page)).toBeUndefined();
  });

  it("sends the Auto mode choice with the planning, which sets the Initiative's switch, and shows the service's refusal", async () => {
    const refusal = "None of the Initiative's Tasks is in Backlog: nothing is left to plan.";
    const fetched = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ message: refusal }, { status: 409 })),
    );
    vi.stubGlobal("fetch", fetched);
    const { page } = await rendered([aTask("a")], false);

    await chooseAutoMode(page, "On");
    await act(async () => {
      planButton(page)?.click();
      await new Promise((resolve) => setTimeout(resolve));
    });

    expect(fetched.mock.calls.map(([url]) => url)).toEqual([
      `/api/initiatives/${INITIATIVE.id}/planning`,
    ]);
    expect(fetched.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ autoMode: true }));
    expect(document.body.textContent).toContain(refusal);
  });

  it("opens the Initiative's conversation on the new planning Thread, saying who plans", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ ...INITIATIVE, planningThreadId: PLANNING_THREAD })),
    );
    const { page, location } = await rendered([aTask("a")], false);

    await act(async () => {
      planButton(page)?.click();
      await new Promise((resolve) => setTimeout(resolve));
    });

    expect(location()).toContain(`initiativeThread=${PLANNING_THREAD}`);
    expect(document.body.textContent).toContain(
      "Angela is planning the Initiative's Tasks in Backlog, in their dependency order.",
    );
  });

  it("is disabled, saying why, while the latest planning Thread's person is answering there", async () => {
    const planned = { ...INITIATIVE, planningThreadId: PLANNING_THREAD };
    const reason =
      "Angela is still planning in the planning Thread: write there, or wait until they finish.";

    const { page } = await rendered([aTask("a")], false, planned, [
      { id: PLANNING_THREAD, state: "answering" },
    ]);
    const button = planButton(page);

    expect(button?.disabled).toBe(true);
    expect(button?.title).toBe(reason);
    expect(
      stillPlanningReason(planned, [{ id: PLANNING_THREAD, state: "waiting" }], "Angela"),
    ).toBe(undefined);
    expect(
      stillPlanningReason(planned, [{ id: "an-earlier-thread", state: "answering" }], "Angela"),
    ).toBe(undefined);
    expect(stillPlanningReason(INITIATIVE, undefined, "Angela")).toBeUndefined();
  });

  it("is offered only on an active Initiative with a Task in Backlog", async () => {
    const { page } = await rendered([aTask("a", { state: "ready" })], false);
    expect(planButton(page)).toBeUndefined();
    expect(canPlanInitiative(INITIATIVE, [aTask("a")])).toBe(true);
    expect(canPlanInitiative({ ...INITIATIVE, state: "shaping" }, [aTask("a")])).toBe(false);
    expect(canPlanInitiative(INITIATIVE, [aTask("a", { state: "planning" })])).toBe(false);
  });
});

describe("the planning progress", () => {
  const planned = { ...INITIATIVE, planningThreadId: PLANNING_THREAD };
  const tasks = [
    aTask("waiting"),
    aTask("planning", { state: "planning", initiativePlanningThreadId: PLANNING_THREAD }),
    aTask("planned", {
      state: "planning",
      initiativePlanningThreadId: PLANNING_THREAD,
      markedPlanned: true,
    }),
    aTask("ready", { state: "ready", markedPlanned: true }),
    aTask("started", { state: "in-progress" }),
  ];

  it("names each Task's step while the Initiative has a planning Thread", () => {
    expect(tasks.map((task) => planningStepOf(planned, task, []))).toEqual([
      "waiting",
      "planning",
      "planned",
      "ready",
      undefined,
    ]);
    expect(PLANNING_STEP_WORDS.planned).toBe("Planned, waiting for your Confirm");
  });

  it("sums it up in the head", () => {
    expect(planningProgressWords(planned, tasks, [])).toBe("2 of 4 Tasks planned");
  });

  it("says nothing before the Initiative is planned", () => {
    expect(planningStepOf(INITIATIVE, tasks[0] as Task, [])).toBeUndefined();
    expect(planningProgressWords(INITIATIVE, tasks, [])).toBeUndefined();
  });
});
