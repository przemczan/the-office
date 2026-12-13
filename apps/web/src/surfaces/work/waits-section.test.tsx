import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Idea, Initiative, Wait, WaitRecord } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ideaQueries, initiativeQueries, waitQueries } from "../../api/work.ts";
import { ToastProvider } from "../../shell/toasts.tsx";
import { AddWaitDialog, IdeaWaits, InitiativeWaitsFold, WaitingBadge } from "./waits-section.tsx";
import { waitsSummary, waitsOf } from "./waits-words.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so the tooltip never resizes.
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const id = (n: number): string => `3f0c2b1a-9d8e-4f7a-8b6c-5d4e3f2a1b${String(n).padStart(2, "0")}`;

const INITIATIVE: Initiative = {
  id: id(1),
  name: "Offline sync",
  outcome: "",
  state: "active",
  originIdeaId: null,
  projectIds: ["mobile"],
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

function anIdea(n: number, fields: Partial<Idea> = {}): Idea {
  return {
    id: id(n),
    title: `Idea ${n}`,
    notes: "",
    projectId: null,
    state: "new",
    taskId: null,
    initiativeId: null,
    foundWhileWorkingOn: null,
    capturedBy: { kind: "user", user: null },
    capturedAt: "2026-11-10T09:00:00.000Z",
    droppedAt: null,
    ...fields,
  } as Idea;
}

function anInitiative(n: number, fields: Partial<Initiative> = {}): Initiative {
  return { ...INITIATIVE, id: id(n), name: `Initiative ${n}`, ...fields };
}

function record(fields: Partial<WaitRecord> & Pick<WaitRecord, "id" | "name">): WaitRecord {
  return { kind: "initiative", state: "active", projectIds: [], archived: false, ...fields };
}

function aWait(waiting: WaitRecord, waitsFor: WaitRecord, holds = true): Wait {
  return { waiting, waitsFor, holds, addedAt: "2026-11-11T09:00:00.000Z", addedBy: "You" };
}

const OFFLINE_SYNC = record({ id: INITIATIVE.id, name: INITIATIVE.name });
const BILLING = record({ id: id(2), name: "Billing", projectIds: ["web"] });
const ACCOUNTS = record({ id: id(3), name: "Accounts", state: "done" });
const EXPORT_IDEA = record({ kind: "idea", id: id(4), name: "Export", state: "dropped" });
const REPORTS = record({ id: id(5), name: "Reports" });

const roots: Root[] = [];

async function render(
  content: ReactNode,
  waits: readonly Wait[],
  read: { ideas?: Idea[]; initiatives?: Initiative[] } = {},
): Promise<void> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(["projects"], []);
  queryClient.setQueryData(waitQueries.all().queryKey, { waits: [...waits] });
  queryClient.setQueryData(ideaQueries.list().queryKey, read.ideas ?? []);
  queryClient.setQueryData(initiativeQueries.list().queryKey, read.initiatives ?? []);
  const router = createRouter({
    routeTree: createRootRoute({ component: () => content }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
}

function button(name: string): HTMLButtonElement | undefined {
  // A button's text is followed by its spinner's style.
  return [...document.body.querySelectorAll("button")].find(
    (found) => found.textContent.startsWith(name) || found.getAttribute("aria-label") === name,
  );
}

function group(label: string): Element | null {
  return document.body.querySelector(`[aria-label="${label}"]`);
}

/** The service's answer to every request, kept with what was asked. */
function answering(status: number, body: unknown) {
  const sent = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
  vi.stubGlobal("fetch", sent);
  return sent;
}

async function press(name: string): Promise<void> {
  await act(async () => {
    button(name)?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("The Initiative's Waits for", () => {
  const waits = [
    aWait(OFFLINE_SYNC, BILLING),
    aWait(OFFLINE_SYNC, ACCOUNTS, false),
    aWait(OFFLINE_SYNC, EXPORT_IDEA, false),
    aWait(REPORTS, OFFLINE_SYNC),
  ];

  it("lists what it waits for and what waits for it, each linked with its state, open while one holds", async () => {
    await render(<InitiativeWaitsFold initiative={INITIATIVE} />, waits);

    const fold = group("Waits for");
    expect(fold?.textContent).toContain("Waits for 3, 1 not done");
    const waitsFor = [
      ...(fold?.querySelectorAll('.task-dependencies[aria-label="Waits for"] li') ?? []),
    ];
    expect(waitsFor.map((row) => row.textContent)).toEqual([
      expect.stringContaining("BillingwebActive"),
      expect.stringContaining("AccountsDone"),
      expect.stringContaining("ExportOffice-wideDropped"),
    ]);
    expect(fold?.querySelector(".wait-record-dropped")?.textContent).toBe("Export");
    expect(fold?.querySelector('a[href="/work/ideas?idea=' + EXPORT_IDEA.id + '"]')).not.toBeNull();
    expect(fold?.querySelector(`a[href="/work/initiatives/${BILLING.id}"]`)).not.toBeNull();
    expect(group("Waited for by")?.textContent).toContain("Reports");
    expect(fold?.querySelector(".record-fold-body")?.hasAttribute("hidden")).toBe(false);
  });

  it("removes a wait on the declared route, saying so", async () => {
    const sent = answering(200, aWait(OFFLINE_SYNC, BILLING, false));
    await render(<InitiativeWaitsFold initiative={INITIATIVE} />, waits);

    await press("Stop waiting for Billing");

    expect(sent.mock.calls[0]?.[0]).toBe(`/api/waits/${INITIATIVE.id}/${BILLING.id}`);
    expect(sent.mock.calls[0]?.[1]).toMatchObject({ method: "DELETE" });
    expect(document.body.textContent).toContain("Offline sync no longer waits for Billing.");
  });

  it("is read-only once the Initiative is Done or archived", async () => {
    await render(
      <InitiativeWaitsFold initiative={{ ...INITIATIVE, state: "done" }} />,
      waits.slice(0, 1),
    );

    expect(button("Add a wait")).toBeUndefined();
    expect(button("Stop waiting for Billing")).toBeUndefined();
  });

  it("shows while the Initiative takes waits, saying it has none; not on an ended one with none", async () => {
    await render(<InitiativeWaitsFold initiative={INITIATIVE} />, []);
    expect(group("Waits for")?.textContent).toContain("Nothing");
    expect(button("Add a wait")).toBeDefined();
    act(() => roots.splice(0).forEach((root) => root.unmount()));
    document.body.replaceChildren();

    await render(<InitiativeWaitsFold initiative={{ ...INITIATIVE, state: "dropped" }} />, []);
    expect(group("Waits for")).toBeNull();
  });
});

describe("Add a wait", () => {
  const ideas = [
    anIdea(6, { title: "Dark mode" }),
    anIdea(7, { title: "Shaped one", state: "shaped" }),
  ];
  const initiatives = [
    INITIATIVE,
    anInitiative(2, { name: "Billing" }),
    anInitiative(8, { name: "Search", state: "done", projectIds: ["web"] }),
    anInitiative(9, { name: "Gone", state: "dropped" }),
  ];
  const waiting = { id: INITIATIVE.id, name: INITIATIVE.name };

  it("offers new Ideas and Initiatives not Dropped, but itself and what it already waits for", async () => {
    await render(
      <AddWaitDialog waiting={waiting} onClose={() => undefined} />,
      [aWait(OFFLINE_SYNC, BILLING)],
      { ideas, initiatives },
    );

    expect(document.body.textContent).toContain("What does Offline sync wait for?");
    const offered = [...document.body.querySelectorAll('[role="radio"]')].map(
      (option) => option.closest("label")?.textContent,
    );
    expect(offered).toEqual([expect.stringContaining("Search"), "Dark mode"]);
  });

  it("adds the wait chosen, saying so", async () => {
    const sent = answering(200, aWait(OFFLINE_SYNC, BILLING));
    await render(<AddWaitDialog waiting={waiting} onClose={() => undefined} />, [], {
      ideas,
      initiatives,
    });

    await act(async () => {
      document.body.querySelector<HTMLElement>('[role="radio"]')?.click();
    });
    await press("Add");

    expect(sent.mock.calls[0]?.[0]).toBe("/api/waits");
    expect(sent.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(String(sent.mock.calls[0]?.[1]?.body))).toEqual({
      waitingId: INITIATIVE.id,
      waitsForId: BILLING.id,
    });
    expect(document.body.textContent).toContain("Offline sync now waits for Billing.");
  });

  it("shows the service's refusal, such as a cycle, in the window", async () => {
    const refusal = "Search already waits for Offline sync, so Offline sync can't wait for Search.";
    answering(422, { statusCode: 422, message: refusal, reasons: [refusal] });
    await render(<AddWaitDialog waiting={waiting} onClose={() => undefined} />, [], {
      ideas,
      initiatives,
    });

    await act(async () => {
      document.body.querySelector<HTMLElement>('[role="radio"]')?.click();
    });
    await press("Add");

    expect(document.body.textContent).toContain("The wait can't be added");
    expect(document.body.textContent).toContain(refusal);
  });
});

describe("An Idea card's waits", () => {
  const idea = anIdea(10, { title: "Offline maps" });
  const ideaRecord = record({ kind: "idea", id: idea.id, name: idea.title, state: "new" });

  it("shows a line of what it waits for, each removable, and a line of what waits for it", async () => {
    await render(<IdeaWaits idea={idea} />, [
      aWait(ideaRecord, BILLING),
      aWait(REPORTS, ideaRecord),
    ]);

    expect(group("Waits for")?.textContent).toContain("Billing");
    expect(group("Waited for by")?.textContent).toContain("Reports");
    expect(button("Stop waiting for Billing")).toBeDefined();
    expect(button("Stop waiting for Reports")).toBeUndefined();
  });

  it("shows nothing while it has no wait", async () => {
    await render(<IdeaWaits idea={idea} />, [aWait(OFFLINE_SYNC, BILLING)]);

    expect(group("Waits")).toBeNull();
  });
});

describe("Waiting", () => {
  it("names the first record not yet Done, and how many more", async () => {
    await render(<WaitingBadge recordId={INITIATIVE.id} />, [
      aWait(OFFLINE_SYNC, ACCOUNTS, false),
      aWait(OFFLINE_SYNC, BILLING),
      aWait(OFFLINE_SYNC, REPORTS),
    ]);

    expect(group("Waits for Billing and 1 more")?.textContent).toContain("Waiting");
  });

  it("shows nothing once everything it waits for is Done or Dropped", async () => {
    await render(<WaitingBadge recordId={INITIATIVE.id} />, [aWait(OFFLINE_SYNC, ACCOUNTS, false)]);

    expect(document.body.textContent).not.toContain("Waiting");
  });

  it("sums up a record waited for alone", () => {
    expect(waitsSummary(waitsOf(INITIATIVE.id, [aWait(REPORTS, OFFLINE_SYNC)]))).toBe(
      "Waits for nothing · waited for by 1",
    );
  });
});
