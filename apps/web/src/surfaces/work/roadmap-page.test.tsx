import type { Roadmap } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageHeadingProvider } from "../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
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

  it("draws its items as the Diagram, under the line, with no tabs", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(diagramOf(page)).not.toBeNull());

    expect(page.querySelector('[role="tablist"]')).toBeNull();
    expect(page.querySelector('[role="tab"]')).toBeNull();
    expect(page.querySelector('[aria-label="Items in the order they can be done"]')).toBeNull();
    expect(page.textContent).toContain("Each item stands after every item it waits for.");
  });

  it("holds the Diagram in the Items block, which folds to its summary", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(diagramOf(page)).not.toBeNull());

    const block = page.querySelector('section.record-fold[aria-label="Items"]');
    expect(block?.contains(diagramOf(page))).toBe(true);
    expect(block?.querySelector(".record-fold-summary")?.textContent).toBe(
      `${PLAN.items.length} items`,
    );
  });

  it("draws each item and each record from outside as a link, under its legend", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(diagramOf(page)).not.toBeNull());

    const links = [...(diagramOf(page)?.querySelectorAll("a") ?? [])];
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
    expect(nodeOf(page, "Old idea").classList).toContain("dropped");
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

  it("gives each item's node a More menu beside its link, and an outside node none", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(diagramOf(page)).not.toBeNull());

    for (const name of ["Accounts", "Sync", "Dark mode", "Old idea"]) {
      const more = buttonNamed(nodeOf(page, name), `More for ${name}`);
      expect(more).toBeDefined();
      // Never inside the link, so pressing it doesn't follow the link.
      expect(more?.closest("a")).toBeNull();
    }
    expect(buttonNamed(page, "More for Login")).toBeUndefined();
    expect(buttonNamed(page, "More for Legacy")).toBeUndefined();
  });

  it("asks before removing an item, then takes it out with a toast", async () => {
    const { page } = await openRoadmap(PLAN, {
      [`DELETE /api/roadmap-items/${rid(11)}`]: () => ({
        status: 200,
        body: { ...PLAN, items: PLAN.items.filter(({ id }) => id !== rid(11)) },
      }),
    });
    await until(() => expect(diagramOf(page)).not.toBeNull());

    await choose(nodeOf(page, "Accounts"), "Accounts", "Remove from the Roadmap");

    const window = dialogNamed("Remove Accounts from the Roadmap?");
    expect(window.textContent).toContain(
      "Accounts stays as it is; only NotHomeAlone v1 no longer lists it.",
    );
    expect(sent.some(({ request }) => request.startsWith("DELETE"))).toBe(false);

    await press(window, "Remove");

    await until(() =>
      expect(document.body.textContent).toContain(
        "Accounts is no longer in the Roadmap NotHomeAlone v1.",
      ),
    );
    expect(sent.some(({ request }) => request === `DELETE /api/roadmap-items/${rid(11)}`)).toBe(
      true,
    );
    await until(() => expect(page.querySelector('[data-node="' + rid(11) + '"]')).toBeNull());
  });

  it("changes nothing when the window is closed instead", async () => {
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(diagramOf(page)).not.toBeNull());

    await choose(nodeOf(page, "Accounts"), "Accounts", "Remove from the Roadmap");
    await press(dialogNamed("Remove Accounts from the Roadmap?"), "Close");

    await until(() => expect(document.body.querySelector('[role="dialog"]')).toBeNull());
    expect(sent.some(({ request }) => request.startsWith("DELETE"))).toBe(false);
    expect(nodeOf(page, "Accounts")).toBeDefined();
  });

  it("shows a refusal in the window", async () => {
    const { page } = await openRoadmap(PLAN, {
      [`DELETE /api/roadmap-items/${rid(11)}`]: () => ({
        status: 409,
        body: { message: "The Roadmap is archived." },
      }),
    });
    await until(() => expect(diagramOf(page)).not.toBeNull());

    await choose(nodeOf(page, "Accounts"), "Accounts", "Remove from the Roadmap");
    await press(dialogNamed("Remove Accounts from the Roadmap?"), "Remove");

    await until(() =>
      expect(dialogNamed("Remove Accounts from the Roadmap?").textContent).toContain(
        "The item can't be removed",
      ),
    );
    expect(document.body.textContent).toContain("The Roadmap is archived.");
  });

  it("is read-only while archived: Restore alone, no item menu", async () => {
    const archived = { ...PLAN, archivedAt: "2026-11-20T09:00:00.000Z" };
    const { page } = await openRoadmap(archived, {
      [`POST /api/roadmaps/${PLAN.id}/restore`]: () => ({ status: 200, body: PLAN }),
    });
    await until(() => expect(buttonNamed(page, "Restore")).toBeDefined());
    await until(() => expect(diagramOf(page)).not.toBeNull());

    expect(page.textContent).toContain("Archived");
    expect(buttonNamed(page, "Edit")).toBeUndefined();
    expect(buttonNamed(page, "Add an item")).toBeUndefined();
    expect(diagramOf(page)?.querySelector("button")).toBeNull();

    await press(page, "Restore");
    await until(() =>
      expect(page.textContent).toContain("NotHomeAlone v1 is back among the Roadmaps."),
    );
    await until(() => expect(buttonNamed(page, "Edit")).toBeDefined());
    await until(() => expect(buttonNamed(page, "More for Accounts")).toBeDefined());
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
    await until(() => expect(candidateNames()).toEqual([expect.stringContaining("Export")]));
    expect(document.body.querySelector('input[aria-label="Idea or Initiative"]')).not.toBeNull();

    tick("Export");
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
    await until(() => expect(candidateNames()).toHaveLength(1));
    tick("Export");
    await press(document.body, "Add");

    await until(() => expect(document.body.textContent).toContain("The item can't be added"));
    expect(document.body.textContent).toContain(
      "Export: Export is in the Roadmap Other: take it out there first.",
    );
  });

  it("offers only Office-wide records and those of the Roadmap's Projects", async () => {
    const roadmap = aRoadmap(1, [], { name: "NotHomeAlone v1", projectIds: ["billing"] });
    const { page } = await openRoadmap(roadmap, {
      "GET /api/ideas": () => ({
        status: 200,
        body: [
          anIdea(21, { title: "Office-wide" }),
          anIdea(22, { title: "Website idea", projectId: "website" }),
        ],
      }),
      "GET /api/initiatives": () => ({
        status: 200,
        body: [anInitiative(23, { name: "Billing work", projectIds: ["billing", "website"] })],
      }),
    });
    await until(() => expect(buttonNamed(page, "Add an item")).toBeDefined());
    act(() => buttonNamed(page, "Add an item")?.click());

    await until(() =>
      expect(candidateNames()).toEqual([
        expect.stringContaining("Billing work"),
        expect.stringContaining("Office-wide"),
      ]),
    );
  });

  it("adds every item ticked, one after another, with one toast", async () => {
    const roadmap = aRoadmap(1, [], { name: "NotHomeAlone v1" });
    const { page } = await openRoadmap(roadmap, {
      "GET /api/ideas": () => ({
        status: 200,
        body: [anIdea(21, { title: "Export" }), anIdea(22, { title: "Import" })],
      }),
      "GET /api/initiatives": () => ({ status: 200, body: [] }),
      [`POST /api/roadmaps/${roadmap.id}/items`]: () => ({ status: 201, body: roadmap }),
    });
    await until(() => expect(buttonNamed(page, "Add an item")).toBeDefined());
    act(() => buttonNamed(page, "Add an item")?.click());
    await until(() => expect(candidateNames()).toHaveLength(2));

    tick("Export");
    // The search narrows what is shown, not what is ticked.
    search("Imp");
    tick("Import");
    await press(document.body, "Add 2");

    await until(() =>
      expect(document.body.textContent).toContain("2 items are in the Roadmap NotHomeAlone v1."),
    );
    expect(document.body.textContent).not.toContain("Add to NotHomeAlone v1");
    expect(
      sent.filter(({ request }) => request.startsWith("POST")).map(({ body }) => body),
    ).toEqual([{ itemId: rid(21) }, { itemId: rid(22) }]);
  });

  it("keeps the window open with each refused item and its reason, the others added", async () => {
    const roadmap = aRoadmap(1, [], { name: "NotHomeAlone v1" });
    const { page } = await openRoadmap(roadmap, {
      "GET /api/ideas": () => ({
        status: 200,
        body: [anIdea(21, { title: "Export" }), anIdea(22, { title: "Import" })],
      }),
      "GET /api/initiatives": () => ({ status: 200, body: [] }),
      [`POST /api/roadmaps/${roadmap.id}/items`]: (body) =>
        (body as { itemId: string }).itemId === rid(21)
          ? { status: 201, body: roadmap }
          : { status: 409, body: { message: "Import is in the Roadmap Other." } },
    });
    await until(() => expect(buttonNamed(page, "Add an item")).toBeDefined());
    act(() => buttonNamed(page, "Add an item")?.click());
    await until(() => expect(candidateNames()).toHaveLength(2));

    tick("Export");
    tick("Import");
    await press(document.body, "Add 2");

    await until(() => expect(document.body.textContent).toContain("The item can't be added"));
    expect(document.body.textContent).toContain("Import: Import is in the Roadmap Other.");
    expect(document.body.textContent).toContain("Add to NotHomeAlone v1");
    expect(sent.filter(({ request }) => request.startsWith("POST"))).toHaveLength(2);
  });
});

/** The names Add an item offers, as their checkboxes' labels read. */
function candidateNames(): (string | undefined)[] {
  return [...document.body.querySelectorAll('input[type="checkbox"]')].map((box) =>
    box.closest("label")?.textContent?.trim(),
  );
}

function tick(name: string): void {
  const box = [...document.body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find(
    (each) => each.closest("label")?.textContent?.includes(name),
  );
  if (!box) throw new Error(`No item ${name} to tick`);
  act(() => box.click());
}

function search(words: string): void {
  const input = document.body.querySelector<HTMLInputElement>(
    'input[aria-label="Idea or Initiative"]',
  );
  if (!input) throw new Error("No search");
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, words);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("a Roadmap's new Idea items", () => {
  const IDEAS = {
    "GET /api/ideas": () => ({
      status: 200,
      body: [
        anIdea(13, { title: "Dark mode", projectId: "billing" }),
        anIdea(14, { title: "Old idea", state: "dropped" }),
      ],
    }),
  };

  it("carry the Idea's shaping actions in their menu, before Remove", async () => {
    const { page } = await openRoadmap(PLAN, IDEAS);
    await until(() => expect(diagramOf(page)).not.toBeNull());

    await openMenu(nodeOf(page, "Dark mode"), "Dark mode");
    await until(() =>
      expect(buttonNamed(document.body, "Shape into a Feature Task")).toBeDefined(),
    );
    const shown = menuLabels();
    expect(shown.slice(0, 3)).toEqual([
      "Shape into a Feature Task",
      "Shape into a Bug Task",
      "Shape into a Chore Task",
    ]);
    expect(shown).toContain("Shape into an Initiative");
    expect(shown.at(-1)).toBe("Remove from the Roadmap");
  });

  it("shape the Idea into a Task of the Kind chosen", async () => {
    const { page } = await openRoadmap(PLAN, {
      ...IDEAS,
      [`POST /api/ideas/${rid(13)}/shape`]: () => ({ status: 400, body: { message: "Not now." } }),
    });
    await until(() => expect(diagramOf(page)).not.toBeNull());
    await openMenu(nodeOf(page, "Dark mode"), "Dark mode");
    await until(() => expect(buttonNamed(document.body, "Shape into a Bug Task")).toBeDefined());

    await press(document.body, "Shape into a Bug Task");

    await until(() =>
      expect(sent.find(({ request }) => request.startsWith("POST /api/ideas"))?.body).toEqual(
        expect.objectContaining({ projectId: "billing", kind: "bug" }),
      ),
    );
  });

  it("are left out of an Initiative's and a Dropped Idea's menu", async () => {
    const { page } = await openRoadmap(PLAN, IDEAS);
    await until(() => expect(diagramOf(page)).not.toBeNull());
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    await openMenu(nodeOf(page, "Sync"), "Sync");
    await until(() => expect(menuLabels()).toEqual(["Remove from the Roadmap"]));
    await openMenu(nodeOf(page, "Old idea"), "Old idea");
    expect(buttonNamed(document.body, "Shape into a Feature Task")).toBeUndefined();
  });
});

function onAPhone(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("a Roadmap's page on a phone", () => {
  it("lists the items in the order given, each with its link, Project, state and marks", async () => {
    onAPhone();
    const { page } = await openRoadmap(PLAN);
    await until(() =>
      expect(itemNames(page)).toEqual(["Accounts", "Sync", "Dark mode", "Old idea"]),
    );

    expect(page.querySelector('[role="tablist"]')).toBeNull();
    expect(diagramOf(page)).toBeNull();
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
    onAPhone();
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(itemNames(page)).toContain("Old idea"));

    const dropped = itemRow(page, "Old idea");
    expect(dropped.classList).toContain("dropped");
    expect(dropped.querySelector(".roadmap-item-title s")?.textContent).toBe("Old idea");
    expect(dropped.textContent).toContain("Dropped");
  });

  it("gives each row its More menu", async () => {
    onAPhone();
    const { page } = await openRoadmap(PLAN);
    await until(() => expect(itemNames(page)).toHaveLength(4));
    for (const name of ["Accounts", "Sync", "Dark mode", "Old idea"]) {
      expect(buttonNamed(itemRow(page, name), `More for ${name}`)).toBeDefined();
    }
  });

  it("gives a row no menu while the Roadmap is archived", async () => {
    onAPhone();
    const { page } = await openRoadmap({ ...PLAN, archivedAt: "2026-11-20T09:00:00.000Z" });
    await until(() => expect(itemNames(page)).toHaveLength(4));
    expect(buttonNamed(itemRow(page, "Accounts"), "More for Accounts")).toBeUndefined();
  });
});

function diagramOf(page: HTMLElement): HTMLElement | null {
  return page.querySelector<HTMLElement>('[role="group"][aria-label="Roadmap diagram"]');
}

/** An item's node in the Diagram, found by its link's name. */
function nodeOf(page: HTMLElement, name: string): HTMLElement {
  const node = [...page.querySelectorAll<HTMLElement>(".roadmap-node")].find(
    (each) => each.querySelector(".roadmap-node-title")?.textContent === name,
  );
  if (!node) throw new Error(`No node ${name}`);
  return node;
}

async function openMenu(scope: HTMLElement, name: string): Promise<void> {
  // A menu left open by an earlier step is closed first.
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));
  });
  await press(scope, `More for ${name}`);
}

async function choose(scope: HTMLElement, name: string, item: string): Promise<void> {
  await openMenu(scope, name);
  await until(() => expect(buttonNamed(document.body, item)).toBeDefined());
  await press(document.body, item);
}

/** The labels of the open menu's items. */
function menuLabels(): string[] {
  return [...document.body.querySelectorAll<HTMLElement>('[role="menu"] button')].map((button) =>
    shownText(button),
  );
}

function dialogNamed(title: string): HTMLElement {
  const dialog = [...document.body.querySelectorAll<HTMLElement>('[role="dialog"]')].find((each) =>
    each.textContent.includes(title),
  );
  if (!dialog) throw new Error(`No window ${title}`);
  return dialog;
}
