import type { Roadmap } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { aProject } from "../../shell/work/publish-a-branch.fixtures.ts";
import { RoadmapPage } from "./roadmap-page.tsx";
import { anIdea, anInitiative, anItem, aRoadmap, rid, summaryOf } from "./roadmap.fixtures.ts";

// jsdom has no layout and no CSS.escape: the Diagram measures its boxes with both.
globalThis.CSS ??= { escape: (value: string) => value } as typeof CSS;
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const PROJECTS = [aProject("billing", "Billing")];

const ACCOUNTS = anItem(11, {
  name: "Accounts",
  state: "active",
  tasks: { done: 2, counted: 5 },
});
const SYNC = anItem(12, {
  name: "Sync",
  state: "waiting",
  waitingWhile: "shaping",
  waitsFor: [
    { kind: "initiative", id: rid(11), name: "Accounts", standing: "holding", inThisRoadmap: true },
    { kind: "initiative", id: rid(30), name: "Login", standing: "done", inThisRoadmap: false },
    { kind: "idea", id: rid(31), name: "Legacy", standing: "dropped", inThisRoadmap: false },
  ],
});
const DARK_MODE = anItem(13, {
  kind: "idea",
  name: "Dark mode",
  projectIds: [],
  state: "ready-to-shape",
});
const OLD_IDEA = anItem(14, { kind: "idea", name: "Old idea", state: "dropped" });

const PLAN = aRoadmap(1, [ACCOUNTS, SYNC, DARK_MODE, OLD_IDEA], {
  name: "NotHomeAlone v1",
  goal: "A family can use it daily",
  progress: { done: 0, counted: 3 },
});

let sent: Sent[] = [];

function openRoadmap(roadmap: Roadmap, answers: Answers = {}): Promise<{ page: HTMLElement }> {
  sent = stubService({
    [`GET /api/roadmaps/${roadmap.id}`]: () => ({ status: 200, body: roadmap }),
    "GET /api/roadmaps": () => ({ status: 200, body: { roadmaps: [summaryOf(roadmap)] } }),
    "GET /api/projects": () => ({ status: 200, body: PROJECTS }),
    ...answers,
  });
  return openPage(`/work/roadmaps/${roadmap.id}`, {
    "work/roadmaps/$roadmapId": () => (
      <PageHeadingProvider setPageHeading={() => undefined}>
        <RoadmapPage />
      </PageHeadingProvider>
    ),
    "work/roadmaps": () => <p>The Roadmaps list</p>,
  });
}

function itemNames(page: HTMLElement): string[] {
  return [
    ...page.querySelectorAll('[aria-label="Items in the order they can be done"] article'),
  ].map((row) => row.getAttribute("aria-label") ?? "");
}

function itemRow(page: HTMLElement, name: string): HTMLElement {
  const row = page.querySelector<HTMLElement>(`article[aria-label="${name}"]`);
  if (!row) throw new Error(`No item ${name}`);
  return row;
}

async function press(scope: ParentNode, name: string): Promise<void> {
  await act(async () => {
    buttonNamed(scope, name)?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

afterEach(() => {
  closePage();
  vi.unstubAllGlobals();
});

describe("a Roadmap's page", () => {
  it("shows its head: name, goal, Projects, who made it and its progress", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(page.querySelector("h2")?.textContent).toBe("NotHomeAlone v1"));

    expect(page.textContent).toContain("A family can use it daily");
    expect(page.textContent).toContain("Billing");
    expect(page.textContent).toContain("· made by the user Ann Lee ·");
    expect(page.textContent).toContain("0 of 3 done");
    expect(buttonNamed(page, "Edit")).toBeDefined();
    expect(buttonNamed(page, "Add an item")).toBeDefined();
    expect(buttonNamed(page, "More for NotHomeAlone v1")).toBeDefined();
    expect(buttonNamed(page, "Restore")).toBeUndefined();
  });

  it("lists the items in the order given, each with its link, Project, state and marks", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() =>
      expect(itemNames(page)).toEqual(["Accounts", "Sync", "Dark mode", "Old idea"]),
    );

    const accounts = itemRow(page, "Accounts");
    expect(accounts.querySelector("a")?.getAttribute("href")).toBe(`/work/initiatives/${rid(11)}`);
    expect(accounts.textContent).toContain("Active");
    expect(accounts.textContent).toContain("2 of 5 Tasks done");

    const sync = itemRow(page, "Sync");
    expect(sync.textContent).toContain("Waiting · Shaping");
    expect(sync.textContent).toContain(
      "Waits for “Accounts”, “Login” (done) (outside this Roadmap), “Legacy” (dropped) (outside this Roadmap)",
    );
    expect(sync.querySelector(".roadmap-item-waits s")?.textContent).toBe("“Legacy”");

    const darkMode = itemRow(page, "Dark mode");
    expect(darkMode.querySelector("a")?.getAttribute("href")).toBe(`/work/ideas?idea=${rid(13)}`);
    expect(darkMode.textContent).toContain("Office-wide");
    expect(darkMode.textContent).toContain("Ready to shape");
  });

  it("keeps a Dropped item in its place, struck through and muted", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(itemNames(page)).toContain("Old idea"));

    const dropped = itemRow(page, "Old idea");
    expect(dropped.classList).toContain("dropped");
    expect(dropped.querySelector(".roadmap-item-title s")?.textContent).toBe("Old idea");
    expect(dropped.textContent).toContain("Dropped");
  });

  it("takes an item out at once, with a toast", async () => {
    const { page } = await openRoadmap(PLAN, {
      [`DELETE /api/roadmap-items/${rid(13)}`]: () => ({
        status: 200,
        body: { ...PLAN, items: PLAN.items.filter(({ id }) => id !== rid(13)) },
      }),
    });
    await until(() => expect(itemNames(page)).toContain("Dark mode"));

    await press(page, "Take Dark mode out of the Roadmap");

    await until(() =>
      expect(page.textContent).toContain("Dark mode is no longer in the Roadmap NotHomeAlone v1."),
    );
    expect(sent.some(({ request }) => request === `DELETE /api/roadmap-items/${rid(13)}`)).toBe(
      true,
    );
    expect(itemNames(page)).toEqual(["Accounts", "Sync", "Old idea"]);
  });

  it("is read-only while archived: Restore alone, no Take out", async () => {
    const archived = { ...PLAN, archivedAt: "2026-11-20T09:00:00.000Z" };
    const { page } = await openRoadmap(archived, {
      [`POST /api/roadmaps/${PLAN.id}/restore`]: () => ({ status: 200, body: PLAN }),
    });
    await until(() => expect(buttonNamed(page, "Restore")).toBeDefined());

    expect(page.textContent).toContain("Archived");
    expect(buttonNamed(page, "Edit")).toBeUndefined();
    expect(buttonNamed(page, "Add an item")).toBeUndefined();
    expect(buttonNamed(page, "Take Dark mode out of the Roadmap")).toBeUndefined();

    await press(page, "Restore");
    await until(() =>
      expect(page.textContent).toContain("NotHomeAlone v1 is back among the Roadmaps."),
    );
    await until(() => expect(buttonNamed(page, "Edit")).toBeDefined());
  });

  it("says No item yet, and offers Add an item, while it holds none", async () => {
    const empty = aRoadmap(2, [], { name: "Empty" });
    const { page } = await openRoadmap(empty);
    await until(() => expect(page.textContent).toContain("No item yet"));

    expect(page.textContent).toContain(
      "Nothing in this Roadmap yet. Add an Idea or an Initiative to it.",
    );
    expect(
      [...page.querySelectorAll("button")].filter((button) =>
        button.textContent.startsWith("Add an item"),
      ),
    ).toHaveLength(2);
  });

  it("shows its empty state under the Diagram too", async () => {
    const { page } = await openRoadmap(aRoadmap(2, [], { name: "Empty" }));
    await until(() => expect(tabNamed(page, "Diagram")).toBeDefined());

    await chooseTab(page, "Diagram");

    expect(page.textContent).toContain(
      "Nothing in this Roadmap yet. Add an Idea or an Initiative to it.",
    );
    expect(page.querySelector('[role="group"][aria-label="Roadmap diagram"]')).toBeNull();
  });

  it("shows Back to Roadmaps when no Roadmap has the id", async () => {
    sent = stubService({
      "GET /api/projects": () => ({ status: 200, body: PROJECTS }),
      [`GET /api/roadmaps/${rid(9)}`]: () => ({
        status: 404,
        body: { message: "No Roadmap has that id." },
      }),
    });
    const { page } = await openPage(`/work/roadmaps/${rid(9)}`, {
      "work/roadmaps/$roadmapId": () => (
        <PageHeadingProvider setPageHeading={() => undefined}>
          <RoadmapPage />
        </PageHeadingProvider>
      ),
    });

    await until(() => expect(page.textContent).toContain("No Roadmap has that id."));
    const back = [...page.querySelectorAll("a")].find(
      (link) => link.textContent === "Back to Roadmaps",
    );
    expect(back?.getAttribute("href")).toBe("/work/roadmaps");
  });
});

describe("Add an item", () => {
  it("offers new Ideas and Initiatives not Dropped in no Roadmap, and adds the one chosen", async () => {
    const roadmap = aRoadmap(1, [ACCOUNTS], { name: "NotHomeAlone v1" });
    const added = aRoadmap(
      1,
      [ACCOUNTS, anItem(21, { kind: "idea", name: "Export", state: "ready-to-shape" })],
      {
        name: "NotHomeAlone v1",
      },
    );
    const { page } = await openRoadmap(roadmap, {
      "GET /api/ideas": () => ({
        status: 200,
        body: [anIdea(21, { title: "Export" }), anIdea(22, { title: "Gone", state: "dropped" })],
      }),
      "GET /api/initiatives": () => ({
        status: 200,
        body: [
          anInitiative(11, { name: "Accounts" }),
          anInitiative(23, { name: "Dropped one", state: "dropped" }),
        ],
      }),
      [`POST /api/roadmaps/${roadmap.id}/items`]: () => ({ status: 201, body: added }),
    });
    await until(() => expect(buttonNamed(page, "Add an item")).toBeDefined());
    act(() => buttonNamed(page, "Add an item")?.click());

    await until(() => expect(document.body.textContent).toContain("Add to NotHomeAlone v1"));
    await until(() =>
      expect(
        [...document.body.querySelectorAll('[role="radio"]')].map((radio) =>
          radio.closest("label")?.textContent?.trim(),
        ),
      ).toEqual([expect.stringContaining("Export")]),
    );
    expect(document.body.querySelector('input[aria-label="Idea or Initiative"]')).not.toBeNull();

    act(() => document.body.querySelector<HTMLElement>('[role="radio"]')?.click());
    await press(document.body, "Add");

    await until(() =>
      expect(document.body.textContent).toContain("Export is in the Roadmap NotHomeAlone v1."),
    );
    expect(sent.find(({ request }) => request.startsWith("POST"))?.body).toEqual({
      itemId: rid(21),
    });
  });

  it("shows a refusal in the window in the service's words", async () => {
    const roadmap = aRoadmap(1, [], { name: "NotHomeAlone v1" });
    const { page } = await openRoadmap(roadmap, {
      "GET /api/ideas": () => ({ status: 200, body: [anIdea(21, { title: "Export" })] }),
      "GET /api/initiatives": () => ({ status: 200, body: [] }),
      [`POST /api/roadmaps/${roadmap.id}/items`]: () => ({
        status: 409,
        body: { message: "Export is in the Roadmap Other: take it out there first." },
      }),
    });
    await until(() => expect(buttonNamed(page, "Add an item")).toBeDefined());
    act(() => buttonNamed(page, "Add an item")?.click());
    await until(() => expect(document.body.querySelector('[role="radio"]')).not.toBeNull());
    act(() => document.body.querySelector<HTMLElement>('[role="radio"]')?.click());
    await press(document.body, "Add");

    await until(() => expect(document.body.textContent).toContain("The item can't be added"));
    expect(document.body.textContent).toContain("take it out there first.");
  });
});

function tabNamed(page: HTMLElement, name: string): HTMLElement | undefined {
  return [...page.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    ({ textContent }) => textContent === name,
  );
}

async function chooseTab(page: HTMLElement, name: string): Promise<void> {
  await act(async () => {
    tabNamed(page, name)?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

function diagramOf(page: HTMLElement): HTMLElement | null {
  return page.querySelector<HTMLElement>('[role="group"][aria-label="Roadmap diagram"]');
}

describe("a Roadmap's List and Diagram", () => {
  it("opens on List, with both tabs", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(itemNames(page)).toHaveLength(4));

    expect(
      [...page.querySelectorAll('[role="tab"]')].map(({ textContent }) => textContent),
    ).toEqual(["List", "Diagram"]);
    expect(tabNamed(page, "List")?.getAttribute("aria-selected")).toBe("true");
    expect(diagramOf(page)).toBeNull();
  });

  it("draws each item and each record from outside as a link on Diagram, under its legend", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(tabNamed(page, "Diagram")).toBeDefined());

    await chooseTab(page, "Diagram");

    const diagram = diagramOf(page);
    expect(diagram).not.toBeNull();
    expect(page.querySelector('[aria-label="Items in the order they can be done"]')).toBeNull();
    const links = [...(diagram?.querySelectorAll("a") ?? [])];
    expect(links.map(({ textContent }) => textContent)).toEqual([
      "LoginDoneoutside this Roadmap",
      "LegacyDroppedoutside this Roadmap",
      "AccountsBIBillingActive2 of 5 Tasks done",
      "Dark modeOffice-wideReady to shape",
      "Old ideaBIBillingDropped",
      "SyncBIBillingWaiting · Shaping",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      `/work/initiatives/${rid(30)}`,
      `/work/ideas?idea=${rid(31)}`,
      `/work/initiatives/${rid(11)}`,
      `/work/ideas?idea=${rid(13)}`,
      `/work/ideas?idea=${rid(14)}`,
      `/work/initiatives/${rid(12)}`,
    ]);
    expect(links[4]?.className).toContain("dropped");
    expect(
      [...page.querySelectorAll('[aria-label="What the arrows mean"] li')].map(
        ({ textContent }) => textContent,
      ),
    ).toEqual([
      "must be Done or Dropped first",
      "the item it waits for is Done",
      "from outside this Roadmap",
    ]);
  });

  it("opens on List again when the page is opened again", async () => {
    const first = await openRoadmap(PLAN);
    await until(() => expect(tabNamed(first.page, "Diagram")).toBeDefined());
    await chooseTab(first.page, "Diagram");
    await until(() => expect(diagramOf(first.page)).not.toBeNull());
    closePage();

    const { page } = await openRoadmap(PLAN);
    await until(() => expect(itemNames(page)).toHaveLength(4));

    expect(tabNamed(page, "List")?.getAttribute("aria-selected")).toBe("true");
    expect(diagramOf(page)).toBeNull();
  });

  it("shows only the List on a phone, with no tabs", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));

    const { page } = await openRoadmap(PLAN);
    await until(() => expect(itemNames(page)).toHaveLength(4));

    expect(page.querySelector('[role="tablist"]')).toBeNull();
    expect(diagramOf(page)).toBeNull();
  });
});
