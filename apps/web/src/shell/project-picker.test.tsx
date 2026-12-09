import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { Project, TaskSummary } from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectQueries } from "../api/projects.ts";
import { taskQueries } from "../api/work.ts";
import { shownText } from "./page.fixtures.tsx";
import {
  firstChoiceFor,
  PROJECTS_SHOWN_AS_TILES,
  ProjectPicker,
  QUICK_PICKS,
  quickPicksFor,
  useProjectPicks,
  type ProjectChoice,
} from "./project-picker.tsx";

// jsdom has no ResizeObserver; the search's list only needs it to exist.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

/** `count` Projects, "Project 1" on, the 37th named Lantern for a search to find. */
function projectsCounting(count: number): Project[] {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const name = number === 37 ? "Lantern" : `Project ${number}`;
    return {
      id: `p${number}`,
      name,
      mark: { label: number === 37 ? "LA" : `P${number}`, colour: "teal" },
    } as Project;
  });
}

function taskIn(projectId: string, createdAt: string): TaskSummary {
  return { id: `task-in-${projectId}-${createdAt}`, projectId, createdAt } as TaskSummary;
}

/** The Tasks added last: in p30, then p20 the newest. */
const TASKS = [taskIn("p30", "2026-12-01T10:00:00Z"), taskIn("p20", "2026-12-02T10:00:00Z")];

describe("quickPicksFor", () => {
  const offered = projectsCounting(50);

  it("puts the starting Project first, then the filter's, then the Tasks added last, each once", () => {
    expect(
      quickPicksFor({
        offered,
        startingProjectId: "p5",
        filter: ["p8", "p5"],
        tasks: [...TASKS, taskIn("p8", "2026-12-03T10:00:00Z")],
        officeWide: false,
      }),
    ).toEqual(["p5", "p8", "p20", "p30"]);
  });

  it(`stops at ${QUICK_PICKS}, one fewer when Office-wide takes the first tile`, () => {
    const tasks = Array.from({ length: 9 }, (_, index) =>
      taskIn(`p${index + 1}`, `2026-12-0${index + 1}T10:00:00Z`),
    );
    const picks = (officeWide: boolean): string[] =>
      quickPicksFor({ offered, startingProjectId: null, filter: "all", tasks, officeWide });

    expect(picks(false)).toEqual(["p9", "p8", "p7", "p6", "p5", "p4"]);
    expect(picks(true)).toHaveLength(QUICK_PICKS - 1);
  });

  it("leaves out a Project not offered, as the Task's own when it moves", () => {
    expect(
      quickPicksFor({
        offered: offered.filter(({ id }) => id !== "p20"),
        startingProjectId: "p99",
        filter: "all",
        tasks: TASKS,
        officeWide: false,
      }),
    ).toEqual(["p30"]);
  });

  it("is the starting Project and the filter's alone while the Task list loads", () => {
    expect(
      quickPicksFor({
        offered,
        startingProjectId: "p5",
        filter: ["p8"],
        tasks: undefined,
        officeWide: false,
      }),
    ).toEqual(["p5", "p8"]);
  });
});

describe("firstChoiceFor", () => {
  const offered = projectsCounting(3);
  const base = { offered, tiles: ["p2", "p3"], officeWide: false, settled: true } as const;

  it("is the starting Project when it is offered", () => {
    expect(firstChoiceFor({ ...base, startingProjectId: "p3" })).toBe("p3");
  });

  it("is the first tile when the starting Project isn't offered, or there is none", () => {
    expect(firstChoiceFor({ ...base, startingProjectId: "gone" })).toBe("p2");
    expect(firstChoiceFor({ ...base, startingProjectId: null })).toBe("p2");
  });

  it("waits with no tile until the quick picks are known, then is the first Project offered", () => {
    expect(
      firstChoiceFor({ ...base, tiles: [], startingProjectId: null, settled: false }),
    ).toBeUndefined();
    expect(firstChoiceFor({ ...base, tiles: [], startingProjectId: null })).toBe("p1");
  });

  it("is Office-wide for an Idea that starts nowhere", () => {
    expect(
      firstChoiceFor({ ...base, tiles: [null], officeWide: true, startingProjectId: null }),
    ).toBeNull();
  });
});

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

function Picker({
  startingProjectId,
  officeWide,
  onChange,
}: {
  readonly startingProjectId: string | null;
  readonly officeWide: boolean;
  readonly onChange: (choice: ProjectChoice) => void;
}): ReactNode {
  const [chosen, setChosen] = useState<ProjectChoice>();
  const projects = useQuery(projectQueries.list());
  const picks = useProjectPicks({ offered: projects.data, startingProjectId, officeWide });
  return (
    <ProjectPicker
      label="Project"
      picks={picks}
      value={chosen === undefined ? picks.firstChoice : chosen}
      onChange={(choice) => {
        setChosen(choice);
        onChange(choice);
      }}
    />
  );
}

function renderPicker({
  count,
  startingProjectId = null,
  officeWide = false,
}: {
  readonly count: number;
  readonly startingProjectId?: string | null;
  readonly officeWide?: boolean;
}) {
  const onChange = vi.fn<(choice: ProjectChoice) => void>();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(projectQueries.list().queryKey, projectsCounting(count));
  queryClient.setQueryData(taskQueries.list().queryKey, TASKS);
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <Picker startingProjectId={startingProjectId} officeWide={officeWide} onChange={onChange} />
      </QueryClientProvider>,
    );
  });
  return onChange;
}

function tiles(): {
  readonly name: string;
  readonly checked: boolean;
  readonly radio: HTMLInputElement;
}[] {
  return [...document.body.querySelectorAll<HTMLInputElement>("input[type=radio]")].map(
    (radio) => ({
      name: shownText(radio.closest("label") ?? radio),
      checked: radio.checked,
      radio,
    }),
  );
}

function tileNames(): string[] {
  return tiles().map(({ name }) => name);
}

function checkedTile(): string | undefined {
  return tiles().find(({ checked }) => checked)?.name;
}

function searchBox(): HTMLInputElement | null {
  return document.body.querySelector<HTMLInputElement>('input[role="combobox"]');
}

function typeInSearch(text: string): void {
  const box = searchBox();
  if (!box) throw new Error("There is no Find a Project box.");
  act(() => {
    box.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function pressInSearch(key: string): void {
  act(() => searchBox()?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
}

/** The list's rows by their names, the marks (hidden from assistive technology) left out. */
function listed(): string[] {
  return [...document.body.querySelectorAll('[role="listbox"] [role="option"]')].map((option) => {
    const named = option.cloneNode(true) as Element;
    for (const hidden of named.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    return named.textContent?.trim() ?? "";
  });
}

describe("ProjectPicker", () => {
  it(`shows every Project as a tile up to ${PROJECTS_SHOWN_AS_TILES}, with no search`, () => {
    renderPicker({ count: PROJECTS_SHOWN_AS_TILES, startingProjectId: "p4" });

    expect(tileNames()).toHaveLength(PROJECTS_SHOWN_AS_TILES);
    expect(checkedTile()).toContain("Project 4");
    expect(searchBox()).toBeNull();
    expect(document.body.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe(
      "Project",
    );
  });

  it("picks a Project with one press on its tile", () => {
    const onChange = renderPicker({ count: 3 });
    expect(checkedTile()).toContain("Project 1");

    act(() => tiles()[2]?.radio.click());

    expect(onChange).toHaveBeenCalledWith("p3");
    expect(checkedTile()).toContain("Project 3");
  });

  it("offers Office-wide first on an Idea's few tiles", () => {
    const onChange = renderPicker({ count: 3, officeWide: true });

    expect(tileNames()).toEqual(["Office-wide", "P1Project 1", "P2Project 2", "P3Project 3"]);
    expect(checkedTile()).toBe("Office-wide");
    act(() => tiles()[1]?.radio.click());
    act(() => tiles()[0]?.radio.click());
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  describe(`past ${PROJECTS_SHOWN_AS_TILES} Projects`, () => {
    it("shows the quick picks as tiles, the starting Project first, then Find a Project", () => {
      renderPicker({ count: PROJECTS_SHOWN_AS_TILES + 1, startingProjectId: "p5" });

      expect(tileNames()).toEqual(["P5Project 5"]);
      expect(checkedTile()).toBe("P5Project 5");
      expect(searchBox()?.placeholder).toBe("Find a Project");
      expect(searchBox()?.getAttribute("aria-label")).toBe("Find a Project");
    });

    it("fills the quick picks from the Tasks added last", () => {
      renderPicker({ count: 50, startingProjectId: "p5" });

      expect(tileNames()).toEqual(["P5Project 5", "P20Project 20", "P30Project 30"]);
    });

    it("filters by name or Mark as you type, and says when nothing matches", () => {
      renderPicker({ count: 50, startingProjectId: "p5" });

      typeInSearch("lant");
      expect(listed()).toEqual(["Lantern"]);

      typeInSearch("P4");
      expect(listed()).toContain("Project 4");

      typeInSearch("no such project");
      expect(listed()).toEqual(["No Project matches."]);
    });

    it("lists every Project offered before anything is typed", () => {
      renderPicker({ count: 50, startingProjectId: "p5" });

      act(() => searchBox()?.click());

      expect(listed()).toHaveLength(50);
    });

    it("picks by keyboard, showing the choice in the box and checking no tile", () => {
      const onChange = renderPicker({ count: 50, startingProjectId: "p5" });

      typeInSearch("lant");
      pressInSearch("Enter");

      expect(onChange).toHaveBeenCalledWith("p37");
      expect(searchBox()?.value).toBe("Lantern");
      expect(document.body.querySelector(".searchable-select-box-mark")?.textContent).toBe("LA");
      expect(checkedTile()).toBeUndefined();
    });

    it("moves through the matches by the arrows", () => {
      const onChange = renderPicker({ count: 50, startingProjectId: "p5" });

      typeInSearch("Project 4");
      pressInSearch("ArrowDown");
      pressInSearch("Enter");

      expect(onChange).toHaveBeenCalledWith("p40");
    });

    it("keeps the starting Project one press away after another is found", () => {
      const onChange = renderPicker({ count: 50, startingProjectId: "p5" });
      typeInSearch("lant");
      pressInSearch("Enter");

      act(() => tiles()[0]?.radio.click());

      expect(onChange).toHaveBeenLastCalledWith("p5");
      expect(checkedTile()).toBe("P5Project 5");
      expect(searchBox()?.value).toBe("");
    });

    it("checks the tile when a quick pick is found in the box", () => {
      renderPicker({ count: 50, startingProjectId: "p5" });

      typeInSearch("Project 20");
      pressInSearch("Enter");

      expect(checkedTile()).toBe("P20Project 20");
      expect(searchBox()?.value).toBe("");
    });

    it("keeps Office-wide as an Idea's first quick pick", () => {
      const onChange = renderPicker({ count: 50, officeWide: true });

      expect(tileNames()[0]).toBe("Office-wide");
      expect(tileNames()).toHaveLength(3);
      expect(checkedTile()).toBe("Office-wide");

      typeInSearch("lant");
      pressInSearch("Enter");
      expect(checkedTile()).toBeUndefined();

      act(() => tiles()[0]?.radio.click());
      expect(onChange).toHaveBeenLastCalledWith(null);
      expect(checkedTile()).toBe("Office-wide");
    });
  });
});
