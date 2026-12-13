import type { RoadmapSummary } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  typed,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { PROJECT_FILTER_STORAGE_KEY } from "../../shell/project-filter/project-filter-store.ts";
import { aProject } from "../../shell/work/publish-a-branch.fixtures.ts";
import { ARCHIVED_ROADMAPS_FOLD_STORAGE_KEY } from "./archived-roadmaps-fold.ts";
import { aRoadmap, aRoadmapSummary, rid } from "./roadmap.fixtures.ts";
import { RoadmapsPage } from "./roadmaps-page.tsx";

const PROJECTS = [aProject("billing", "Billing"), aProject("search", "Search")];

const NOT_HOME_ALONE = aRoadmapSummary(1, {
  name: "NotHomeAlone v1",
  goal: "A family can use it daily",
  projectIds: ["billing", "search"],
  progress: { done: 4, counted: 12 },
  readyToShape: 2,
  waiting: 3,
  items: [{ kind: "idea", id: rid(11) }],
});

const SEARCH_V2 = aRoadmapSummary(2, {
  name: "Search v2",
  projectIds: ["search"],
  progress: { done: 3, counted: 3 },
  items: [{ kind: "initiative", id: rid(12) }],
});

const OLD = aRoadmapSummary(3, {
  name: "Old plan",
  projectIds: ["billing"],
  archivedAt: "2026-11-20T09:00:00.000Z",
  progress: { done: 1, counted: 2 },
  items: [{ kind: "idea", id: rid(13) }],
});

let sent: Sent[] = [];

function openRoadmaps(
  roadmaps: readonly RoadmapSummary[],
  answers: Answers = {},
): Promise<{ readonly page: HTMLElement }> {
  sent = stubService({
    "GET /api/roadmaps": () => ({ status: 200, body: { roadmaps } }),
    "GET /api/projects": () => ({ status: 200, body: PROJECTS }),
    ...answers,
  });
  return openPage("/work/roadmaps", {
    "work/roadmaps": RoadmapsPage,
    "work/roadmaps/$roadmapId": () => <p>The Roadmap's page</p>,
  });
}

function rowNames(page: HTMLElement, list = "Roadmaps"): string[] {
  return [...page.querySelectorAll(`[aria-label="${list}"] article`)].map(
    (row) => row.getAttribute("aria-label") ?? "",
  );
}

function rowNamed(page: HTMLElement, name: string): HTMLElement {
  const found = page.querySelector<HTMLElement>(`article[aria-label="${name}"]`);
  if (!found) throw new Error(`No row ${name}`);
  return found;
}

function create(): HTMLButtonElement | undefined {
  return buttonNamed(document.body, "Create");
}

afterEach(() => {
  localStorage.removeItem(PROJECT_FILTER_STORAGE_KEY);
  localStorage.removeItem(ARCHIVED_ROADMAPS_FOLD_STORAGE_KEY);
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
    window.dispatchEvent(new StorageEvent("storage", { key: ARCHIVED_ROADMAPS_FOLD_STORAGE_KEY }));
  });
  closePage();
});

describe("Work › Roadmaps", () => {
  it("lists the Roadmaps not archived, each with its goal, Projects, progress and counts", async () => {
    const { page } = await openRoadmaps([NOT_HOME_ALONE, SEARCH_V2, OLD]);
    await until(() => expect(rowNames(page)).toEqual(["NotHomeAlone v1", "Search v2"]));

    expect(page.textContent).toContain(
      "A plan of Ideas and Initiatives, in the order they can be done.",
    );
    const first = rowNamed(page, "NotHomeAlone v1");
    expect(first.querySelector("a")?.getAttribute("href")).toBe(`/work/roadmaps/${rid(1)}`);
    expect(first.textContent).toContain("A family can use it daily");
    expect(first.textContent).toContain("Billing");
    expect(first.textContent).toContain("Search");
    expect(first.textContent).toContain("4 of 12 done");
    expect(first.textContent).toContain("2 ready to shape · 3 waiting");
    expect(rowNamed(page, "Search v2").textContent).toContain("All done");
    expect(rowNamed(page, "Search v2").textContent).not.toContain("waiting");
  });

  it("folds the archived ones under Archived, and remembers the fold in this browser", async () => {
    const { page } = await openRoadmaps([NOT_HOME_ALONE, OLD]);
    await until(() => expect(buttonNamed(page, "Archived 1")).toBeDefined());

    expect(rowNames(page, "Archived Roadmaps")).toEqual([]);
    act(() => buttonNamed(page, "Archived 1")?.click());

    expect(rowNames(page, "Archived Roadmaps")).toEqual(["Old plan"]);
    expect(rowNamed(page, "Old plan").textContent).toContain("1 of 2 done");
    expect(rowNamed(page, "Old plan").textContent).toContain("archived");
    expect(localStorage.getItem(ARCHIVED_ROADMAPS_FOLD_STORAGE_KEY)).toBe("true");
  });

  it("leaves the Archived fold out while none is archived", async () => {
    const { page } = await openRoadmaps([NOT_HOME_ALONE]);
    await until(() => expect(rowNames(page)).toEqual(["NotHomeAlone v1"]));

    expect(page.querySelector(".roadmaps-archived")).toBeNull();
  });

  it("shows a Roadmap while any of its Projects is shown, and counts the others", async () => {
    localStorage.setItem(PROJECT_FILTER_STORAGE_KEY, JSON.stringify(["billing"]));
    const { page } = await openRoadmaps([NOT_HOME_ALONE, SEARCH_V2]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
    });

    await until(() => expect(rowNames(page)).toEqual(["NotHomeAlone v1"]));
    expect(page.textContent).toContain("1 more Roadmap in other Projects");
    expect(page.textContent).toContain("Show all projects");
  });

  it("says when there is no Roadmap at all, or none in the Projects shown", async () => {
    const { page } = await openRoadmaps([]);
    await until(() => expect(page.textContent).toContain("No Roadmaps yet."));
    closePage();

    localStorage.setItem(PROJECT_FILTER_STORAGE_KEY, JSON.stringify(["billing"]));
    const { page: filtered } = await openRoadmaps([SEARCH_V2]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
    });
    await until(() => expect(filtered.textContent).toContain("No Roadmap in the Projects shown."));
  });

  it("makes a Roadmap with New Roadmap, Create disabled until it is whole, and opens its page", async () => {
    const made = aRoadmap(7, [], {
      name: "NotHomeAlone v1",
      goal: "A family can use it daily",
      projectIds: ["billing"],
    });
    const { page } = await openRoadmaps([], {
      "POST /api/roadmaps": () => ({ status: 201, body: made }),
    });
    await until(() => expect(buttonNamed(page, "New Roadmap")).toBeDefined());
    act(() => buttonNamed(page, "New Roadmap")?.click());
    await until(() => expect(document.body.textContent).toContain("Projects"));

    expect(create()?.disabled).toBe(true);
    typed(document.body, "Name", "NotHomeAlone v1");
    typed(document.body, "Goal", "A family can use it daily");
    expect(create()?.disabled).toBe(true);
    act(() =>
      document.body
        .querySelector<HTMLInputElement>('input[type="checkbox"][value="billing"]')
        ?.click(),
    );
    expect(create()?.disabled).toBe(false);

    await act(async () => {
      create()?.click();
      await new Promise((resolve) => setTimeout(resolve));
    });

    await until(() => expect(document.body.textContent).toContain("The Roadmap's page"));
    expect(sent.find(({ request }) => request === "POST /api/roadmaps")?.body).toEqual({
      name: "NotHomeAlone v1",
      goal: "A family can use it daily",
      projectIds: ["billing"],
    });
    expect(document.body.textContent).toContain("Roadmap created: NotHomeAlone v1.");
  });

  it("starts New Roadmap with the Projects the filter shows chosen", async () => {
    localStorage.setItem(PROJECT_FILTER_STORAGE_KEY, JSON.stringify(["search"]));
    const { page } = await openRoadmaps([]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_FILTER_STORAGE_KEY }));
    });
    await until(() => expect(buttonNamed(page, "New Roadmap")).toBeDefined());
    act(() => buttonNamed(page, "New Roadmap")?.click());

    await until(() =>
      expect(
        [...document.body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map(
          ({ value, checked }) => [value, checked],
        ),
      ).toEqual([
        ["search", true],
        ["billing", false],
      ]),
    );
  });

  it("shows a refusal in the window in the service's words", async () => {
    const { page } = await openRoadmaps([], {
      "POST /api/roadmaps": () => ({ status: 400, body: { message: "Name is too long." } }),
    });
    await until(() => expect(buttonNamed(page, "New Roadmap")).toBeDefined());
    act(() => buttonNamed(page, "New Roadmap")?.click());
    await until(() => expect(document.body.textContent).toContain("Projects"));
    typed(document.body, "Name", "Plan");
    typed(document.body, "Goal", "Ship it");
    act(() =>
      document.body
        .querySelector<HTMLInputElement>('input[type="checkbox"][value="billing"]')
        ?.click(),
    );
    await act(async () => {
      buttonNamed(document.body, "Create")?.click();
      await new Promise((resolve) => setTimeout(resolve));
    });

    await until(() => expect(document.body.textContent).toContain("The Roadmap can't be created"));
    expect(document.body.textContent).toContain("Name is too long.");
  });
});
