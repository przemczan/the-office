import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonNamed, closePage, openPage, stubService, until } from "./page.fixtures.tsx";
import { Rail } from "./rail.tsx";
import { RAIL_SECTIONS_STORAGE_KEY } from "./rail-store.ts";

vi.mock("./work/use-work-section-counts.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./work/use-work-section-counts.ts")>()),
  useWorkSectionCounts: () => ({ tasks: 24, ideas: 3, initiatives: 5 }),
}));

const ROUTES = {
  now: Rail,
  work: Rail,
  "work/ideas": Rail,
  "work/initiatives/$id": Rail,
  "tasks/$id": Rail,
};

const SECTION_NAMES = [
  "Tasks, 24 open",
  "Ideas, 3 new",
  "Initiatives, 5 in Shaping or Active",
  "Pull requests",
  "CI runs",
  "Days",
  "Archived",
];

async function openRail(path: string): Promise<HTMLElement> {
  stubService({});
  const { page } = await openPage(path, ROUTES);
  await until(() => expect(page.querySelector("nav")).not.toBeNull());
  return page;
}

function expand(page: HTMLElement): void {
  act(() => buttonNamed(page, "Expand sidebar")?.click());
}

function sectionsList(page: HTMLElement): HTMLElement | null {
  return page.querySelector<HTMLElement>('[aria-label="Work\'s sections"]');
}

function sectionNames(page: HTMLElement): string[] {
  return [...(sectionsList(page)?.querySelectorAll("a") ?? [])].map(
    (link) => link.getAttribute("aria-label") ?? "",
  );
}

function litLabels(page: HTMLElement): string[] {
  return [...page.querySelectorAll('.shell-rail-list [aria-current="page"]')].map(
    (item) => item.getAttribute("aria-label") ?? "",
  );
}

// The rail's choices live in module stores: put them back through the controls that made them.
afterEach(() => {
  const page = document.body;
  act(() => buttonNamed(page, "Show Work's sections")?.click());
  act(() => buttonNamed(page, "Collapse sidebar")?.click());
  localStorage.clear();
  closePage();
});

describe("the expanded rail's Work sections", () => {
  it("lists the seven sections in order under Work, with their counts while above 0", async () => {
    const page = await openRail("/now");
    expand(page);

    expect(sectionNames(page)).toEqual(SECTION_NAMES);
    expect(litLabels(page)).toEqual(["Now"]);
  });

  it.each([
    ["/work", "Tasks, 24 open"],
    ["/work/ideas", "Ideas, 3 new"],
    ["/tasks/abc", "Tasks, 24 open"],
    ["/work/initiatives/abc", "Initiatives, 5 in Shaping or Active"],
  ])("lights only the section shown on %s", async (path, shown) => {
    const page = await openRail(path);
    expand(page);

    expect(litLabels(page)).toEqual([shown]);
  });

  it("folds the sections, lights Work instead, and keeps the choice in this browser", async () => {
    const page = await openRail("/work/ideas");
    expand(page);
    act(() => buttonNamed(page, "Hide Work's sections")?.click());

    expect(sectionsList(page)).toBeNull();
    expect(litLabels(page)).toEqual(["Work"]);
    expect(localStorage.getItem(RAIL_SECTIONS_STORAGE_KEY)).toBe("false");

    act(() => buttonNamed(page, "Show Work's sections")?.click());
    expect(sectionNames(page)).toEqual(SECTION_NAMES);
    expect(localStorage.getItem(RAIL_SECTIONS_STORAGE_KEY)).toBe("true");
  });
});

describe("the icon rail's tray", () => {
  it("hangs under Work on a Work page, naming each section with its count and drawing none", async () => {
    const page = await openRail("/work/ideas");

    expect(sectionNames(page)).toEqual(SECTION_NAMES);
    expect(sectionsList(page)?.textContent).toBe("");
    expect(litLabels(page)).toEqual(["Ideas, 3 new"]);
  });

  it("is gone on the other pages", async () => {
    const page = await openRail("/now");

    expect(sectionsList(page)).toBeNull();
    expect(litLabels(page)).toEqual(["Now"]);
  });

  it("shows on a Task's page with Tasks lit", async () => {
    const page = await openRail("/tasks/abc");

    expect(litLabels(page)).toEqual(["Tasks, 24 open"]);
  });
});
