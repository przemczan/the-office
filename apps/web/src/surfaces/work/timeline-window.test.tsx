import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { Task, TaskStages, TaskTimeline } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { threadQueries } from "../../api/conversations.ts";
import { dutyQueries, roleQueries } from "../../api/people.ts";
import { pipelineQueries } from "../../api/pipelines.ts";
import {
  aStart,
  aStretch,
  at,
  aTimeline,
  DECISION,
  DEVELOPERS_THREAD,
  IMPLEMENT_RUN,
  READ_AT,
} from "./task-timeline.fixtures.ts";
import { TimelineStrip } from "./timeline-strip.tsx";
import { TimelineWindow } from "./timeline-window.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK = {
  id: "6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  title: "Sort the Archived table",
  state: "done",
} as unknown as Task;

function onAPhone(isPhone: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isPhone && query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** Shows `content` on the Task's page; with no Timeline given, reading it is left to `fetch`. */
async function shown(content: ReactNode, timeline?: TaskTimeline) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  if (timeline) {
    queryClient.setQueryData(pipelineQueries.taskTimeline(TASK.id).queryKey, timeline);
  }
  queryClient.setQueryData(pipelineQueries.taskStages(TASK.id).queryKey, {
    stages: [{ stage: { key: "implement", kind: "agent" }, state: "done", runs: [] }],
  } as unknown as TaskStages);
  queryClient.setQueryData(threadQueries.conversationOnTask(TASK.id).queryKey, { tabs: [] });
  queryClient.setQueryData(roleQueries.list().queryKey, []);
  queryClient.setQueryData(dutyQueries.list().queryKey, []);
  const rootRoute = createRootRoute();
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/tasks/$taskId",
        component: () => content,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [`/tasks/${TASK.id}`] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await router.load();
  });
  return router;
}

async function openedWindow(timeline?: TaskTimeline) {
  const onOpenRun = vi.fn<(stageKey: string, runId: string) => void>();
  const onLeave = vi.fn<() => void>();
  const router = await shown(
    <TimelineWindow
      task={TASK}
      onOpenRun={onOpenRun}
      onLeave={onLeave}
      onClose={() => undefined}
    />,
    timeline,
  );
  return { onOpenRun, onLeave, router };
}

function text(): string {
  return document.body.textContent;
}

function details(): string {
  return document.querySelector('[aria-label="The stretch picked"]')?.textContent ?? "";
}

/** The Button's own style tag stands before or after its words, so they are looked for within. */
function button(words: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find(
    (one) => one.textContent.includes(words) || one.getAttribute("aria-label") === words,
  );
  if (!found) throw new Error(`There is no ${words} button.`);
  return found;
}

function dimmedBars(): number {
  return document.querySelectorAll(".lanes-chart-bar.dimmed").length;
}

function switchOf(label: string): HTMLElement | undefined {
  return (
    [...document.querySelectorAll("label")]
      .find(({ textContent }) => textContent.includes(label))
      ?.querySelector<HTMLElement>('[role="switch"]') ?? undefined
  );
}

async function press(element: HTMLElement | undefined): Promise<void> {
  if (!element) throw new Error("There is nothing to press.");
  await act(async () => element.click());
}

beforeEach(() => {
  onAPhone(false);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(READ_AT);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the Timeline's strip", () => {
  it("says how long it took, what ran, the two longest waits and the rest", async () => {
    const onOpen = vi.fn<() => void>();
    await shown(<TimelineStrip task={TASK} onOpen={onOpen} />, aTimeline());
    expect(text()).toContain("6 h 12 min");
    expect(text()).toContain("Its Stages ran 50 min");
    expect(text()).toContain("Waiting on you 4 h 11 min");
    expect(text()).toContain("Paused 53 min");
    expect(text()).toContain("and 18 min more");
    await press(button("Open Timeline"));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("isn't there for a Task that hasn't started", async () => {
    await shown(<TimelineStrip task={TASK} onOpen={() => undefined} />, aTimeline([]));
    expect(document.querySelector(".timeline-strip")).toBeNull();
  });

  it("says it couldn't be read, and reads it again", async () => {
    const fetching = vi.fn<() => Promise<Response>>(() => Promise.reject(new Error("No answer.")));
    vi.stubGlobal("fetch", fetching);
    await shown(<TimelineStrip task={TASK} onOpen={() => undefined} />);
    await vi.waitFor(() => expect(text()).toContain("Couldn't read where its time went."));
    const reads = fetching.mock.calls.length;
    await press(button("Try again"));
    expect(fetching.mock.calls.length).toBeGreaterThan(reads);
  });
});

describe("the Timeline's window", () => {
  it("opens with the sentence, the totals and the longest stretch picked", async () => {
    await openedWindow(aTimeline());
    expect(text()).toContain("Timeline: Sort the Archived table");
    expect(text()).toContain("Mostly waiting on you: 4 h 11 min of 6 h 12 min.");
    expect(text()).toContain("Planning took 48 min before that.");
    expect(document.querySelectorAll('[aria-label="Where the time went"] button')).toHaveLength(5);
    expect(details()).toContain("4 of 6");
    expect(details()).toContain("3 h 19 min");
    expect(details()).toContain("Your review, round 1");
    expect(details()).toContain("You sent it back to Implement.");
  });

  it("opens a run in its Stage's history", async () => {
    const { onOpenRun } = await openedWindow(aTimeline());
    await press(button("Earlier stretch"));
    await press(button("Earlier stretch"));
    await press(button("Open run in Stage history"));
    expect(onOpenRun).toHaveBeenCalledWith("implement", IMPLEMENT_RUN);
  });

  it("leaves for the Decision a stretch waited on", async () => {
    const { onLeave, router } = await openedWindow(aTimeline());
    await press(button("Earlier stretch"));
    await press(button("Open the Decision"));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(router.state.location.search).toEqual({
      taskThread: DEVELOPERS_THREAD,
      decision: DECISION,
    });
  });

  it("dims the other kinds as one is pressed, and brings them back", async () => {
    await openedWindow(aTimeline());
    await press(button("Retrying20 min"));
    expect(dimmedBars()).toBe(10);
    await press(button("Retrying20 min"));
    expect(dimmedBars()).toBe(0);
  });

  it("keeps the figures as Planning is shown, in a lane of its own", async () => {
    await openedWindow(aTimeline());
    await press(switchOf("Show Planning"));
    expect(document.querySelector('[role="group"][aria-label="Planning"]')).not.toBeNull();
    expect(text()).toContain("Mostly waiting on you: 4 h 11 min of 6 h 12 min.");
    expect(details()).toContain("5 of 7");
  });

  it("folds long waits by itself once it took more than a day", async () => {
    await openedWindow(aTimeline());
    expect(switchOf("Fold long waits")?.getAttribute("aria-checked")).toBe("false");
    document.body.replaceChildren();
    const long = aStart({
      to: at("12:00", 1),
      stretches: [
        aStretch("working", at("09:12"), at("10:00")),
        aStretch("waiting-on-you", at("10:00"), at("12:00", 1)),
      ],
    });
    await openedWindow(aTimeline([long]));
    expect(switchOf("Fold long waits")?.getAttribute("aria-checked")).toBe("true");
    expect(text()).toContain("Waits over an hour are folded and not to scale.");
  });

  it("shows the latest start first and another as it is chosen", async () => {
    const first = aStart({
      to: at("09:42"),
      planning: [],
      stretches: [aStretch("working", at("09:12"), at("09:42"))],
    });
    const second = aStart({ number: 2, startedOver: { by: "Ann", at: at("09:12") } });
    await openedWindow(aTimeline([first, second]));
    expect(text()).toContain("Started over by Ann at 09:12.");
    expect(text()).toContain("of 6 h 12 min.");
    await press(button("1 of 2"));
    expect(text()).toContain("Mostly working: its Stages ran for 30 min of 30 min.");
  });

  it("shows the same stretches as a table", async () => {
    await openedWindow(aTimeline());
    await press(button("Show as a table"));
    const rows = [...document.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(6);
    expect([...(rows[5]?.children ?? [])].map(({ textContent }) => textContent)).toEqual([
      "Tue 22 Dec 14:31",
      "Paused",
      "Implement",
      "2",
      "53 min",
      "Waiting on you",
    ]);
  });

  it("notes that part of an older Task wasn't kept", async () => {
    await openedWindow(aTimeline([aStart({ partlyKept: true, planning: [] })]));
    expect(text()).toContain("Part of this one wasn't kept");
    expect(switchOf("Show Planning")).toBeUndefined();
  });

  it("lists the stretches on a phone, the details under the one pressed", async () => {
    onAPhone(true);
    await openedWindow(aTimeline());
    expect(document.querySelector(".lanes-chart")).toBeNull();
    expect(switchOf("Fold long waits")).toBeUndefined();
    const rows = document.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Stretches"] > li > button',
    );
    expect(rows).toHaveLength(6);
    await press(rows[0]);
    expect(rows[0]?.parentElement?.textContent).toContain(
      "The Project already ran its limit of Tasks.",
    );
    await press(rows[0]);
    expect(details()).toBe("");
  });

  it("says the Timeline couldn't be read", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("No answer.")));
    await openedWindow();
    await vi.waitFor(() => expect(text()).toContain("Couldn't read this Task's Timeline"));
    expect(button("Try again")).toBeDefined();
  });
});
