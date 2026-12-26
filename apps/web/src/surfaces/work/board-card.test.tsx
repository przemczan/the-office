import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { QueuedTask, Task } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../shell/toasts.tsx";
import { BoardCard, type BoardCardProps } from "./board-card.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK = {
  id: "6f1e2d3c-4b5a-4c7d-8e9f-0a1b2c3d4e5f",
  title: "Login fails after a password reset",
  projectId: "the-office",
  priority: "normal",
  state: "done",
  kind: "bug",
  blockedBy: [],
} as unknown as Task;

let root: Root | undefined;

/** Whether the mark is, or holds, what `selector` finds. */
function holds(mark: Element | undefined, selector: string): boolean {
  return mark?.matches(selector) === true || mark?.querySelector(selector) != null;
}

async function card(task: Task, extra: Partial<BoardCardProps> = {}): Promise<HTMLElement> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <BoardCard
          task={task}
          projects={[]}
          planner={undefined}
          waiting={false}
          queued={undefined}
          queuedBehind={[]}
          blockers={[]}
          peopleWorking={[]}
          stageName={undefined}
          draggable={false}
          dragging={false}
          dropBefore={false}
          dropAfter={false}
          onDragStart={() => undefined}
          onDragEnd={() => undefined}
          {...extra}
        />
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await router.load();
  });
  return page;
}

describe("a board card's Kind mark", () => {
  beforeEach(() => vi.stubGlobal("fetch", () => Promise.resolve(Response.json([]))));
  afterEach(() => {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("follows the Project's mark on every card, a Done one's too, Bug's tinted", async () => {
    const page = await card(TASK);
    const marks = [...(page.querySelector(".board-card-marks")?.children ?? [])];

    expect(holds(marks[0], ".board-card-project")).toBe(true);
    expect(holds(marks[1], '.kind-bug[role="img"][aria-label="Bug"]')).toBe(true);
  });

  it("names a Feature and a Chore quietly", async () => {
    const page = await card({ ...TASK, state: "backlog", kind: "chore" });

    expect(page.querySelector('[role="img"][aria-label="Chore"]')?.className).toBe(
      "plain-mark kind-mark kind-chore",
    );
  });
});

describe("a board card's edge", () => {
  beforeEach(() => vi.stubGlobal("fetch", () => Promise.resolve(Response.json([]))));
  afterEach(() => {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("is dashed and neutral on a Parked Task", async () => {
    const page = await card({ ...TASK, state: "parked" });

    expect(page.querySelector(".board-card")?.className).toMatch(/edge-parked edge-dashed/);
  });

  it("keeps the dash on a Parked Task waiting on you, in the Decision's colour", async () => {
    const page = await card({ ...TASK, state: "parked" }, { waiting: true });
    const classes = page.querySelector(".board-card")?.classList;

    expect(classes?.contains("edge-decision")).toBe(true);
    expect(classes?.contains("edge-dashed")).toBe(true);
    expect(classes?.contains("edge-parked")).toBe(false);
  });
});

function stubPhone(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("a board card on a phone", () => {
  const BACKLOG = { ...TASK, state: "backlog" } as Task;
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json([])));
    stubPhone();
  });
  afterEach(() => {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("never drags, though it hasn't started", async () => {
    const page = await card(BACKLOG);

    expect(page.querySelector("article")?.getAttribute("draggable")).toBe("false");
  });

  it("offers Reorder in its More while it can move", async () => {
    const onSelect = vi.fn<() => void>();
    const page = await card(BACKLOG, { reorderItem: { label: "Reorder Backlog", onSelect } });

    act(() => page.querySelector<HTMLElement>('button[aria-label^="More for"]')?.click());
    const reorder = [...document.querySelectorAll<HTMLElement>(".sheet-action")].find(
      (each) => each.textContent === "Reorder Backlog",
    );
    act(() => reorder?.click());

    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("swaps More for Move up and Move down while its column is reordered", async () => {
    const onDown = vi.fn<() => void>();
    const page = await card(BACKLOG, { reorder: { onDown } });

    const up = page.querySelector<HTMLButtonElement>('button[aria-label^="Move up"]');
    const down = page.querySelector<HTMLButtonElement>('button[aria-label^="Move down"]');
    expect(page.querySelector('button[aria-label^="More for"]')).toBeNull();
    expect(up?.disabled).toBe(true);
    expect(down?.disabled).toBe(false);
    act(() => down?.click());
    expect(onDown).toHaveBeenCalledOnce();
  });

  it("makes its title link inert while its column is reordered", async () => {
    const page = await card(BACKLOG, { reorder: {} });
    const link = page.querySelector<HTMLAnchorElement>(".board-card-title");

    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => link?.dispatchEvent(click));

    expect(link?.getAttribute("aria-disabled")).toBe("true");
    expect(click.defaultPrevented).toBe(true);
  });
});

describe("a queued card in the Queued column", () => {
  beforeEach(() => vi.stubGlobal("fetch", () => Promise.resolve(Response.json([]))));
  afterEach(() => {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const READY: Task = { ...TASK, state: "ready" };
  const queued = (heldByOtherWork: boolean): QueuedTask => ({
    taskId: TASK.id,
    place: 3,
    queuedAt: "2026-11-14T09:00:00.000Z",
    reasons: [],
    shortReasons: [],
    usageShortReasons: [],
    heldByOtherWork,
    behind: [],
  });

  it("shows its place in the queue, with a readable name", async () => {
    const page = await card(READY, { queued: queued(false), inQueuedColumn: true });

    expect(page.querySelector('[role="img"][aria-label="Place 3"]')?.textContent).toBe("3");
  });

  it("looks quieter only while other work holds it", async () => {
    const held = await card(READY, { queued: queued(true), inQueuedColumn: true });
    expect(held.querySelector(".board-card.held-by-other-work")).not.toBeNull();
    act(() => root?.unmount());

    const next = await card(READY, { queued: queued(false), inQueuedColumn: true });
    expect(next.querySelector(".board-card.held-by-other-work")).toBeNull();
  });

  it("leaves a Parked card's queued resume in In progress as it is", async () => {
    const page = await card({ ...TASK, state: "parked" }, { queued: queued(true) });

    expect(page.querySelector('[aria-label="Place 3"]')).toBeNull();
    expect(page.querySelector(".held-by-other-work")).toBeNull();
  });

  it("says on a Parked card's mark which usage cap holds its resume", async () => {
    const reason = "Routine's cap (50% of the 5-hour window) · resumes 14:30";
    const page = await card(
      { ...TASK, state: "parked" },
      { queued: { ...queued(false), shortReasons: [reason], usageShortReasons: [reason] } },
    );

    expect(page.querySelector(`[aria-label="Parked · ${reason}"]`)).not.toBeNull();
  });
});
