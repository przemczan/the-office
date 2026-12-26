import { OFFICE_ICON_FILES, OFFICE_LOGO_FILES } from "@the-office/ui";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  choosePalette,
  closePage,
  openPage,
  stubService,
  until,
} from "./page.fixtures.tsx";
import { Rail } from "./rail.tsx";
import { RAIL_SECTIONS_STORAGE_KEY, railSectionsStorageKey } from "./rail-store.ts";
import { sectionsName, SURFACES } from "./surfaces.ts";

vi.mock("./work/use-work-section-counts.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./work/use-work-section-counts.ts")>()),
  useWorkSectionCounts: () => ({ tasks: 24, ideas: 3, initiatives: 5 }),
}));

const ROUTES = {
  now: Rail,
  work: Rail,
  "work/ideas": Rail,
  "work/initiatives/$id": Rail,
  "work/experiments/$id": Rail,
  "work/roadmaps/$id": Rail,
  "tasks/$id": Rail,
  people: Rail,
  "people/$id": Rail,
  authority: Rail,
  hire: Rail,
  stats: Rail,
  "stats/system-health": Rail,
  "files-spaces/$id": Rail,
};

const SECTION_NAMES = [
  "Tasks, 24 open",
  "Ideas, 3 new",
  "Initiatives, 5 in Shaping or Active",
  "Experiments",
  "Roadmaps",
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

function sectionsNameOf(label: string): string {
  const surface = SURFACES.find((each) => each.label === label);
  if (surface === undefined) throw new Error(`No surface ${label}.`);
  return sectionsName(surface);
}

function sectionsList(page: HTMLElement, surface = "Work"): HTMLElement | null {
  return page.querySelector<HTMLElement>(`[aria-label="${sectionsNameOf(surface)}"]`);
}

function sectionNames(page: HTMLElement, surface = "Work"): string[] {
  return [...(sectionsList(page, surface)?.querySelectorAll("a") ?? [])].map(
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
  for (const surface of ["Work", "People", "Stats"]) {
    act(() => buttonNamed(page, `Show ${sectionsNameOf(surface)}`)?.click());
  }
  act(() => buttonNamed(page, "Collapse sidebar")?.click());
  localStorage.clear();
  closePage();
});

describe("the expanded rail's Work sections", () => {
  it("lists the eight sections in order under Work, with their counts while above 0", async () => {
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
    ["/work/experiments/abc", "Experiments"],
    ["/work/roadmaps/abc", "Roadmaps"],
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

describe("People's and Stats' sections", () => {
  it("lists People's and Stats' sections with no counts, each surface's under it", async () => {
    const page = await openRail("/now");
    expand(page);

    expect(sectionNames(page, "People")).toEqual(["People", "Authority"]);
    expect(sectionNames(page, "Stats")).toEqual(["Tokens and cost", "System health"]);
    expect(litLabels(page)).toEqual(["Now"]);
  });

  it.each([
    ["/people", "People"],
    ["/people/jan", "People"],
    ["/hire", "People"],
    ["/authority", "Authority"],
    ["/stats", "Tokens and cost"],
    ["/stats/system-health", "System health"],
  ])("lights only the section shown on %s", async (path, shown) => {
    const page = await openRail(path);
    expand(page);

    expect(litLabels(page)).toEqual([shown]);
  });

  it("hangs a tray under the surface on its pages, drawing no label", async () => {
    const page = await openRail("/authority");

    expect(sectionNames(page, "People")).toEqual(["People", "Authority"]);
    expect(sectionsList(page, "People")?.textContent).toBe("");
    expect(sectionsList(page, "Stats")).toBeNull();
    expect(litLabels(page)).toEqual(["Authority"]);
  });

  it("keeps each surface's fold on its own, and Work's under the key it had", async () => {
    const page = await openRail("/stats");
    expand(page);
    act(() => buttonNamed(page, "Hide Stats' sections")?.click());

    expect(sectionsList(page, "Stats")).toBeNull();
    expect(litLabels(page)).toEqual(["Stats"]);
    expect(sectionNames(page, "Work")).toEqual(SECTION_NAMES);
    expect(sectionNames(page, "People")).toEqual(["People", "Authority"]);
    expect(localStorage.getItem(railSectionsStorageKey("Stats"))).toBe("false");
    expect(localStorage.getItem(RAIL_SECTIONS_STORAGE_KEY)).toBeNull();
    expect(railSectionsStorageKey("Work")).toBe(RAIL_SECTIONS_STORAGE_KEY);
  });
});

describe("the rail's surfaces", () => {
  it("lists Servers and Files spaces after Projects and lights it on a Files space's pages", async () => {
    const page = await openRail("/files-spaces/abc");
    const labels = [...page.querySelectorAll(".shell-rail-list a[aria-label]")].map(
      (link) => link.getAttribute("aria-label") ?? "",
    );

    const projects = labels.indexOf("Projects");
    expect(labels.slice(projects, projects + 3)).toEqual(["Projects", "Servers", "Files spaces"]);
    expect(litLabels(page)).toEqual(["Files spaces"]);
  });
});

function logo(page: HTMLElement): HTMLImageElement | null {
  return page.querySelector<HTMLImageElement>('a[aria-label="The Office"] img');
}

describe("the rail's logo", () => {
  afterEach(() => choosePalette("light"));

  it("is the icon while collapsed and the full logo while expanded, in a link named The Office", async () => {
    const page = await openRail("/now");
    choosePalette("light");

    expect(logo(page)?.getAttribute("src")).toBe(OFFICE_ICON_FILES.light);

    expand(page);

    expect(logo(page)?.getAttribute("src")).toBe(OFFICE_LOGO_FILES.light);
    expect(logo(page)?.alt).toBe("");
  });

  it("swaps to the dark versions as a dark palette is chosen, and back", async () => {
    const page = await openRail("/now");

    choosePalette("midnight");
    expect(logo(page)?.getAttribute("src")).toBe(OFFICE_ICON_FILES.dark);

    expand(page);
    expect(logo(page)?.getAttribute("src")).toBe(OFFICE_LOGO_FILES.dark);

    choosePalette("paper");
    expect(logo(page)?.getAttribute("src")).toBe(OFFICE_LOGO_FILES.light);
  });
});
