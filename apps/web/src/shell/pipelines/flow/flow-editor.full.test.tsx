import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConditionGroup, RoleCardOptions, Stage, StageProblem } from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import ELK from "elkjs/lib/elk.bundled.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../toasts.tsx";
import type { StageCommandSource } from "../stage-commands.ts";
import { FlowEditor, useFlowEditorControls } from "./flow-editor.tsx";
import { OfficeFlowEditor } from "./office-flow-editor.tsx";
import { TaskFlowEditor } from "./task-flow-editor.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// No Web Worker in jsdom: Auto-align lays out with elkjs in-process, as the worker would.
vi.mock("./elk-in-worker.ts", () => ({ elkInWorker: () => Promise.resolve(new ELK()) }));

const IMPLEMENT: Stage = {
  kind: "agent",
  key: "implement",
  name: "Implement",
  optional: false,
  role: "developer",
  brief: "Build it.",
  session: "fresh",
  budget: 100_000,
  position: { x: 0, y: 0 },
  routes: [{ to: "tests", condition: null }],
};
const TESTS: Stage = {
  kind: "script",
  key: "tests",
  name: "Tests",
  optional: false,
  command: "test",
  position: { x: 308, y: 0 },
  routes: [{ to: "publish", condition: null }],
};
const PUBLISH: Stage = {
  kind: "publish",
  key: "publish",
  name: "Publish",
  optional: false,
  position: { x: 616, y: 0 },
  routes: [{ to: null, condition: null }],
};

const LIBRARY: StageCommandSource = {
  kind: "library",
  projects: [
    { name: "the-office", commands: [{ key: "docs-changed", name: "Docs changed" }] },
    { name: "notnullsoft", commands: [{ key: "lint", name: "Lint" }] },
  ],
};

/** The Stages as the editor last changed them. */
const seen: { stages: readonly Stage[] } = { stages: [] };

function Host({
  stages,
  problems,
  warnings,
}: {
  readonly stages: readonly Stage[];
  readonly problems: readonly StageProblem[];
  readonly warnings: readonly StageProblem[];
}): ReactNode {
  const [draft, setDraft] = useState(stages);
  return (
    <OfficeFlowEditor
      stages={draft}
      onChange={(changed) => {
        seen.stages = changed;
        setDraft(changed);
      }}
      problems={problems}
      warnings={warnings}
      roles={[]}
      duties={[]}
      // An Agent Stage's panel reads the Roles it may name.
      options={{ knownRoles: [] } as unknown as RoleCardOptions}
      commands={LIBRARY}
    />
  );
}

/** "Edit for this Task" with `started` Stages locked. */
function TaskHost({
  stages,
  started,
  problems,
}: {
  readonly stages: readonly Stage[];
  readonly started: ReadonlyMap<string, string>;
  readonly problems: readonly StageProblem[];
}): ReactNode {
  const [draft, setDraft] = useState(stages);
  return (
    <TaskFlowEditor
      stages={draft}
      onChange={(changed) => {
        seen.stages = changed;
        setDraft(changed);
      }}
      started={started}
      problems={problems}
      warnings={[]}
      roles={[]}
      duties={[]}
      // An Agent Stage's panel reads the Roles it may name.
      options={{ knownRoles: [] } as unknown as RoleCardOptions}
      commands={LIBRARY}
    />
  );
}

async function rendered(
  stages: readonly Stage[] = [IMPLEMENT, TESTS, PUBLISH],
  problems: readonly StageProblem[] = [],
  warnings: readonly StageProblem[] = [],
): Promise<HTMLElement> {
  return mounted(<Host stages={stages} problems={problems} warnings={warnings} />);
}

async function mounted(content: ReactNode): Promise<HTMLElement> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    createRoot(page).render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{content}</ToastProvider>
      </QueryClientProvider>,
    );
  });
  return page;
}

function wordsOf(element: Element): string {
  return [...element.childNodes]
    .filter(({ nodeName }) => nodeName !== "STYLE")
    .map(({ textContent }) => textContent ?? "")
    .join("")
    .trim();
}

function buttonNamed(name: string, within: ParentNode = document): HTMLButtonElement {
  const button = [...within.querySelectorAll("button")].find(
    (candidate) => candidate.getAttribute("aria-label") === name || wordsOf(candidate) === name,
  );
  if (!button) throw new Error(`No button "${name}".`);
  return button;
}

async function press(name: string, within?: ParentNode): Promise<void> {
  const button = buttonNamed(name, within);
  await act(async () => button.click());
}

function selects(label: string): HTMLSelectElement[] {
  return [...document.querySelectorAll<HTMLSelectElement>(`select[aria-label="${label}"]`)];
}

async function choose(select: HTMLSelectElement | undefined, value: string): Promise<void> {
  if (!select) throw new Error("No such select.");
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function conditionOf(key: string, routeIndex = 0): ConditionGroup | null | undefined {
  return seen.stages.find((stage) => stage.key === key)?.routes?.[routeIndex]?.condition;
}

function routePanel(): HTMLElement {
  const panel = document.querySelector<HTMLElement>('section[aria-label="Route"]');
  if (!panel) throw new Error("No route panel.");
  return panel;
}

/** Opens a route out of `stage` by its row in Routes out, the one leading to `target`. */
async function openRoute(stage: string, target: string): Promise<void> {
  await press(stage);
  const row = [...document.querySelectorAll(".flow-route-row-words")].find((button) =>
    button.textContent?.includes(`→ ${target}`),
  );
  if (!(row instanceof HTMLButtonElement))
    throw new Error(`No route to ${target} under Routes out.`);
  await act(async () => row.click());
}

/** Opens Tests' route to Publish and gives it a condition. */
async function openTestsRoute(): Promise<void> {
  await openRoute("Tests", "Publish");
  const holds = routePanel().querySelector<HTMLInputElement>('input[value="holds"]');
  await act(async () => holds?.click());
}

function routesOf(key: string): Stage["routes"] {
  return seen.stages.find((stage) => stage.key === key)?.routes;
}

function frameOf(page: HTMLElement): Element {
  const frame = page.querySelector(".flow-viewport-frame");
  if (!frame) throw new Error("No canvas frame.");
  return frame;
}

/** A finger's event on the canvas: `pointerType` touch, with the pointer's id. */
function finger(frame: Element, type: string, pointerId: number, x: number, y: number): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, "pointerId", { value: pointerId });
  Object.defineProperty(event, "pointerType", { value: "touch" });
  act(() => void frame.dispatchEvent(event));
}

function translation(page: HTMLElement): { x: number; y: number; zoom: number } {
  const transform = page.querySelector<HTMLElement>(".flow-viewport-content")?.style.transform;
  const [, x, y, zoom] =
    /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(transform ?? "") ?? [];
  return { x: Number(x), y: Number(y), zoom: Number(zoom) };
}

describe("the flow editor's condition builder", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([]))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("opens a route's panel, and When these hold starts with the previous Stage ended Done", async () => {
    await rendered();
    await openTestsRoute();
    expect(routePanel().textContent).toContain("Route from Tests to Publish");
    expect(routePanel().textContent).toContain("1 of 1 route out of Tests");
    expect(conditionOf("tests")).toEqual({
      combine: "all",
      tests: [{ kind: "stage", stage: null, is: "done" }],
    });
    expect(selects("What it tests")[0]?.selectedOptions[0]?.textContent).toBe(
      "The previous Stage (Tests)",
    );
    expect(routePanel().textContent).toContain("Followed when Tests ended Done, with no limit.");
  });

  it("builds a test of each kind a Stage has, ran N or more times with its Stepper", async () => {
    await rendered();
    await openTestsRoute();
    for (const is of ["failed", "skipped", "changed", "unchanged"] as const) {
      await choose(selects("Test")[0], is);
      expect(conditionOf("tests")?.tests[0]).toEqual({ kind: "stage", stage: null, is });
    }
    await choose(selects("Test")[0], "ran");
    expect(conditionOf("tests")?.tests[0]).toEqual({
      kind: "stage",
      stage: null,
      is: "ran",
      times: 2,
    });
    await press("Raise Times", routePanel());
    expect(conditionOf("tests")?.tests[0]).toMatchObject({ is: "ran", times: 3 });
    expect(routePanel().textContent).toContain("Tests ran 3 or more times");
  });

  it("tests any other Stage by its name, later ones included, and the Definition of Done", async () => {
    await rendered();
    await openTestsRoute();
    const subjects = [...(selects("What it tests")[0]?.options ?? [])].map(
      ({ textContent }) => textContent,
    );
    expect(subjects).toEqual([
      "The previous Stage (Tests)",
      "Implement",
      "Publish",
      "The Definition of Done",
      "A Project command",
    ]);
    await choose(selects("What it tests")[0], "stage:implement");
    await choose(selects("Test")[0], "changed");
    await press("Add a test", routePanel());
    await choose(selects("What it tests")[1], "definitionOfDone");
    expect(conditionOf("tests")?.tests).toEqual([
      { kind: "stage", stage: "implement", is: "changed" },
      { kind: "definitionOfDone", is: "some-not-met" },
    ]);
    await choose(selects("Test")[1], "all-met");
    expect(conditionOf("tests")?.tests[1]).toEqual({ kind: "definitionOfDone", is: "all-met" });
    expect(routePanel().textContent).toContain(
      "Followed when Implement changed files and the Definition of Done is all Reported met, with no limit.",
    );
  });

  it("joins the tests with or under Any of, nests a group and removes it", async () => {
    await rendered();
    await openTestsRoute();
    await press("Add a test", routePanel());
    await press("Any of", routePanel());
    expect(conditionOf("tests")?.combine).toBe("any");
    expect(routePanel().querySelector(".condition-join")?.textContent).toBe("or");
    await press("Add a group", routePanel());
    expect(conditionOf("tests")?.tests[2]).toEqual({
      combine: "all",
      tests: [{ kind: "stage", stage: null, is: "failed" }],
    });
    expect(routePanel().textContent).toContain(
      "Followed when Tests ended Done, Tests ended Done or Tests ended Failed, with no limit.",
    );
    await press("Remove this group", routePanel());
    expect(conditionOf("tests")?.tests).toHaveLength(2);
    await press("Remove this test", routePanel());
    expect(conditionOf("tests")?.tests).toHaveLength(1);
  });

  it("runs a Project command, offering every key with the Projects that have it", async () => {
    await rendered();
    await openTestsRoute();
    await choose(selects("What it tests")[0], "command");
    const commands = selects("Project command")[0];
    expect([...(commands?.options ?? [])].map(({ textContent }) => textContent)).toEqual([
      "Choose a command…",
      "docs-changed · in the-office",
      "lint · in notnullsoft",
    ]);
    await choose(commands, "docs-changed");
    expect(conditionOf("tests")?.tests[0]).toEqual({ kind: "command", key: "docs-changed" });
    expect(routePanel().textContent).toContain("Holds when it exits 0.");
    expect(routePanel().textContent).toContain(
      "docs-changed runs as Tests ends, as a Script Stage's command runs",
    );
  });

  it("Otherwise takes the condition away", async () => {
    await rendered();
    await openTestsRoute();
    const otherwise = routePanel().querySelector<HTMLInputElement>('input[value="otherwise"]');
    await act(async () => otherwise?.click());
    expect(conditionOf("tests")).toBeNull();
    expect(routePanel().querySelector(".condition-group")).toBeNull();
  });

  it("offers When it fails on an Agent Stage's route only, as the ended-Failed test alone", async () => {
    await rendered();
    await openRoute("Tests", "Publish");
    expect(routePanel().querySelector('input[value="fails"]')).toBeNull();
    await openRoute("Implement", "Tests");
    const fails = routePanel().querySelector<HTMLInputElement>('input[value="fails"]');
    await act(async () => fails?.click());
    expect(conditionOf("implement")).toEqual({
      combine: "all",
      tests: [{ kind: "stage", stage: null, is: "failed" }],
    });
    expect(routePanel().textContent).toContain("When Implement ends Failed.");
    expect(routePanel().textContent).toContain("Followed when Implement fails, with no limit.");
  });
});

/** Each route line's classes, whose highlight modifiers the hover tests read. */
function lineClasses(): string[] {
  return [...document.querySelectorAll(".flow-canvas-route-line")].map(
    (line) => line.getAttribute("class") ?? "",
  );
}

async function hover(element: Element, over: boolean): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent(over ? "mouseover" : "mouseout", { bubbles: true }));
  });
}

describe("the flow editor's routes and their limits", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([]))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("offers every Stage as where a route goes, its own and earlier ones too, then End", async () => {
    await rendered();
    await openRoute("Tests", "Publish");
    const goesTo = routePanel().querySelector("select");
    expect([...(goesTo?.options ?? [])].map(({ textContent }) => textContent)).toEqual([
      "Implement",
      "Tests",
      "Publish",
      "End",
    ]);
    expect(routePanel().textContent).toContain(
      "Any Stage, this one or an earlier one to go back, or End to make Tests a final Stage.",
    );
  });

  it("starts a route turned back at most 3 times, and its limit is stepped or taken away", async () => {
    await rendered();
    await openRoute("Tests", "Publish");
    expect(routePanel().textContent).toContain("A route on: it starts at No limit.");
    await choose(routePanel().querySelector("select") ?? undefined, "implement");
    expect(routesOf("tests")).toEqual([{ to: "implement", condition: null, limit: 3 }]);
    expect(routePanel().textContent).toContain("A route back: it starts at 3.");
    expect(routePanel().textContent).toContain(
      "Always followed: it is Tests's one route out, at most 3 times in a walk; then you're asked (or the CTO first).",
    );
    await press("Raise times on the route to Implement", routePanel());
    expect(routesOf("tests")?.[0]?.limit).toBe(4);
    const noLimit = routePanel().querySelector<HTMLInputElement>(".flow-route-limit-none input");
    await act(async () => noLimit?.click());
    expect(routesOf("tests")?.[0]?.limit).toBeNull();
    expect(buttonNamed("Raise times on the route to Implement", routePanel()).disabled).toBe(true);
    await act(async () => noLimit?.click());
    expect(routesOf("tests")?.[0]?.limit).toBe(3);
  });

  it("lists each route out with its Goes to and At most, and adds a row by its form", async () => {
    await rendered();
    await press("Implement");
    const routesOut = document.querySelector<HTMLElement>('section[aria-label="Routes out"]');
    expect(
      routesOut?.querySelectorAll('[role="group"][aria-label="At most, route to Tests"]'),
    ).toHaveLength(1);
    expect(routesOut?.textContent).toContain(
      "A route back starts at 3, a route on at No limit. Every loop needs one route with a limit, so the walk always ends.",
    );
    await press("Add a route");
    // Otherwise is taken already: When it fails and When these hold are offered.
    expect(buttonsNamed("Otherwise")).toEqual([]);
    await press("When it fails");
    expect(routesOf("implement")).toEqual([
      {
        to: "publish",
        condition: { combine: "all", tests: [{ kind: "stage", stage: null, is: "failed" }] },
        limit: null,
      },
      { to: "tests", condition: null },
    ]);
    await press("Implement");
    expect(document.querySelector('section[aria-label="Routes out"]')?.textContent).toContain(
      "When it fails→ Publish",
    );
    // When it fails stays first and Otherwise last.
    expect(buttonNamed("Move the route to Publish down").disabled).toBe(true);
    expect(buttonNamed("Move the route to Tests up").disabled).toBe(true);
  });

  it("routes a Publish Stage by its results, each result leading to one place", async () => {
    const conflict: ConditionGroup = {
      combine: "all",
      tests: [{ kind: "stage", stage: null, is: "conflict" }],
    };
    const publishing: Stage = {
      ...PUBLISH,
      routes: [
        { to: "implement", condition: conflict, limit: 3 },
        { to: null, condition: null, limit: null },
      ],
    };
    await rendered([IMPLEMENT, TESTS, publishing]);
    expect(document.body.textContent).toContain("publishes by the Project's mode");
    await press("Publish");
    const routesOut = document.querySelector<HTMLElement>('section[aria-label="Routes out"]');
    expect(routesOut?.textContent).toContain("When it ends Conflict→ Implement");
    await press("Add a route");
    expect(buttonsNamed("When these hold")).toEqual([]);
    await press("When it ends…");
    expect(routesOf("publish")?.[1]).toEqual({
      to: null,
      condition: { combine: "all", tests: [] },
      limit: null,
    });
    const results = [...routePanel().querySelectorAll<HTMLLabelElement>(".flow-route-result")];
    expect(results.map((result) => result.textContent)).toEqual([
      "Published",
      "Nothing to publish",
      "ConflictGoes to Implement by another route",
      "After publishing failed",
      "Failed",
    ]);
    expect(results[2]?.querySelector("input")?.disabled).toBe(true);
    await act(async () => results[3]?.querySelector("input")?.click());
    await act(async () => results[4]?.querySelector("input")?.click());
    expect(conditionOf("publish", 1)).toEqual({
      combine: "any",
      tests: [
        { kind: "stage", stage: null, is: "after-publishing-failed" },
        { kind: "stage", stage: null, is: "failed" },
      ],
    });
    expect(routePanel().textContent).toContain(
      "Followed when it ends After publishing failed or Failed, with no limit.",
    );
  });

  it("adds a Publish Stage, publishing by the Project's publishing mode, its panel only Publishes", async () => {
    await rendered();
    await press("Add a Stage");
    await press("Publish Stage");
    expect(seen.stages.find(({ name }) => name === "Publish 2")).toMatchObject({
      kind: "publish",
      key: "publish-2",
    });
    const panel = document.querySelector<HTMLElement>('section[aria-label="Publish 2"]');
    expect(panel?.textContent).toContain("Publish Stage · 4 of 4 in the Pipeline's order");
    expect(panel?.querySelector<HTMLSelectElement>("select")?.value).toBe("publishing-mode");
    expect(panel?.textContent).toContain(
      "The Office publishes with its own git and credentials: no Agent and no Project command runs here.",
    );
  });

  it("draws a route back with its ≤N× mark, names its limit and counts the routes back", async () => {
    const back: Stage = {
      ...TESTS,
      routes: [
        {
          to: "implement",
          condition: { combine: "all", tests: [{ kind: "stage", stage: null, is: "failed" }] },
          limit: 2,
        },
        { to: "publish", condition: null, limit: null },
      ],
    };
    await rendered([IMPLEMENT, back, PUBLISH]);
    expect(document.body.textContent).toContain("3 Stages · 4 routes · 1 route back");
    const marks = [...document.querySelectorAll("[data-flow-limit-mark]")].map((mark) => [
      mark.getAttribute("data-flow-limit-mark"),
      mark.textContent,
    ]);
    // jsdom measures every card 0 by 0, where a mark finds no room on its line: the canvas draws
    // only the marks that fit, and the row always shows its own.
    expect(marks.filter(([id]) => id !== "tests:0")).toEqual([]);
    const row = buttonNamed("Route from Tests to Implement, at most 2 times");
    expect(row.textContent).toContain("≤2×");
    expect(document.querySelector('[aria-label="What the lines mean"]')?.textContent).toContain(
      "≤N×At most N times",
    );
  });

  it("highlights the routes of a hovered Stage or route, and dims the rest", async () => {
    await rendered([IMPLEMENT, TESTS, PUBLISH]);
    const card = document.querySelector('[data-flow-stage="tests"]') as HTMLElement;
    expect(lineClasses().some((name) => name.includes("--highlight-"))).toBe(false);
    await hover(card, true);
    const withStage = lineClasses();
    expect(withStage.filter((name) => name.includes("--highlight-into"))).toHaveLength(1);
    expect(withStage.filter((name) => name.includes("--highlight-out"))).toHaveLength(1);
    expect(withStage.filter((name) => name.includes("--highlight-dimmed"))).toHaveLength(
      withStage.length - 2,
    );
    await hover(card, false);
    expect(lineClasses().some((name) => name.includes("--highlight-"))).toBe(false);
    const row = document.querySelector('[data-flow-route="tests:0"]') as HTMLElement;
    await hover(row, true);
    const withRoute = lineClasses();
    expect(withRoute.filter((name) => name.includes("--highlight-out"))).toHaveLength(1);
    expect(withRoute.filter((name) => name.includes("--highlight-dimmed"))).toHaveLength(
      withRoute.length - 1,
    );
  });
});

describe("the flow editor's problems", () => {
  const COMMAND_PROBLEM: StageProblem = {
    stageKey: "tests",
    at: { kind: "route", routeIndex: 0, testPath: [0] },
    level: "problem",
    text: "The condition of Tests' route to Publish runs the Project command docs-changed, which notnullsoft doesn't have, and Full is notnullsoft's default.",
  };
  const CONFLICT_WARNING: StageProblem = {
    stageKey: "publish",
    at: { kind: "stage" },
    level: "warning",
    text: "Publish: no route takes Conflict, so a conflict asks you.",
  };
  const WITH_COMMAND: Stage = {
    ...TESTS,
    routes: [
      {
        to: "publish",
        condition: { combine: "all", tests: [{ kind: "command", key: "docs-changed" }] },
      },
      { to: null, condition: null },
    ],
  };

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([]))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("lists each problem as a link to its spot, and shows it on the select there", async () => {
    await rendered([IMPLEMENT, WITH_COMMAND, PUBLISH], [COMMAND_PROBLEM], [CONFLICT_WARNING]);
    expect(document.body.textContent).toContain("The Pipeline can't be saved yet");
    expect(document.body.textContent).toContain("Worth a look, though it doesn't hold Save");
    expect(document.querySelector('section[aria-label="Route"]')).toBeNull();

    await press(
      COMMAND_PROBLEM.text,
      document.querySelector('[aria-label="Problems"]') ?? document,
    );
    const select = selects("Project command")[0];
    expect(select?.value).toBe("docs-changed");
    // The panel's alert holds a route's own problems only: one on a test shows under its select.
    expect(routePanel().querySelector(".condition-test")?.textContent).toContain(
      COMMAND_PROBLEM.text,
    );

    await press(
      CONFLICT_WARNING.text,
      document.querySelector('[aria-label="Warnings"]') ?? document,
    );
    expect(document.querySelector('section[aria-label="Publish"]')).not.toBeNull();
  });
});

const positionsOf = (stages: readonly Stage[]) =>
  stages.map(({ key, position }) => [key, position?.x, position?.y]);

async function renderedTask(
  started: Readonly<Record<string, string>>,
  problems: readonly StageProblem[] = [],
): Promise<void> {
  seen.stages = [IMPLEMENT, TESTS, PUBLISH];
  await mounted(
    <TaskHost
      stages={[IMPLEMENT, TESTS, PUBLISH]}
      started={new Map(Object.entries(started))}
      problems={problems}
    />,
  );
}

function buttonsNamed(name: string): HTMLButtonElement[] {
  return [...document.querySelectorAll("button")].filter(
    (button) => button.getAttribute("aria-label") === name || wordsOf(button) === name,
  );
}

describe("the flow editor for a Task, its started Stages locked", () => {
  const DONE = "Done: started, so it can't be changed";
  const ROUTES_LOCKED: StageProblem = {
    stageKey: "tests",
    at: { kind: "route", routeIndex: 0 },
    level: "problem",
    text: "Stage 2 · Tests: it has started, so its routes out stay as they are. To change where the walk goes, change the routes of a Stage that hasn't started.",
  };

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([]))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("shows a locked Stage's lock and state, with no +, no Move or Remove, and its routes read only", async () => {
    await renderedTask({ implement: "Done" });
    expect(
      document.querySelector(`[aria-label="Flow"] [role="img"][aria-label="${DONE}"]`),
    ).not.toBeNull();
    expect(document.querySelector('[data-flow-stage="implement"]')?.textContent).toContain("Done");
    expect(buttonsNamed("Draw a route from Implement")).toEqual([]);
    expect(buttonsNamed("Draw a route from Tests")).toHaveLength(1);

    await press("Implement");
    for (const direction of ["earlier", "later"]) {
      const move = buttonNamed(`Move Implement ${direction}`);
      expect(move.disabled).toBe(true);
      expect(move.title).toBe("Started, so it keeps its place in the order");
    }
    expect(buttonsNamed("Move Implement up")).toEqual([]);
    expect(buttonsNamed("Move Implement down")).toEqual([]);
    expect(buttonsNamed("More for Implement")).toEqual([]);
    const add = buttonNamed("Add a route");
    expect([add.disabled, add.title]).toEqual([true, DONE]);
    expect(buttonNamed("Remove the route to Tests").disabled).toBe(true);
    expect(
      document.querySelector<HTMLFieldSetElement>('section[aria-label="Implement"] fieldset')
        ?.disabled,
    ).toBe(true);
    const fields = document.querySelector<HTMLFieldSetElement>(
      'section[aria-label="Routes out"] fieldset',
    );
    expect([fields?.disabled, fields?.title]).toEqual([true, DONE]);

    await press("Tests");
    expect(buttonNamed("Move Tests later").disabled).toBe(false);
  });

  it("draws a route from a Stage that hasn't started into a locked one", async () => {
    await renderedTask({ publish: "Done" });
    await press("Implement");
    await press("Add a route");
    await press("When these hold");
    expect(seen.stages.find(({ key }) => key === "implement")?.routes?.map(({ to }) => to)).toEqual(
      ["publish", "tests"],
    );
  });

  it("adds a Stage after the last started one in the order, beside it on the canvas", async () => {
    await renderedTask({ implement: "Done", tests: "Done" });
    await press("Implement");
    await press("Add a Stage");
    await press("Gate");
    // 76 right of Tests stands Publish, so the Gate goes down until it covers no card.
    expect(positionsOf(seen.stages)).toEqual([
      ["implement", 0, 0],
      ["tests", 308, 0],
      ["gate", 616, 80],
      ["publish", 616, 0],
    ]);
  });

  it("links the check's problem on a locked Stage's route to the route, read only, with no Insert", async () => {
    await renderedTask({ tests: "Failed" }, [ROUTES_LOCKED]);
    await press(ROUTES_LOCKED.text, document.querySelector('[aria-label="Problems"]') ?? document);
    expect(routePanel().textContent).toContain("Route from Tests to Publish");
    const insert = buttonNamed("Insert a Stage on this route", routePanel());
    expect([insert.disabled, insert.title]).toEqual([
      true,
      "Failed: started, so it can't be changed",
    ]);
    expect(buttonNamed("Remove route", routePanel()).disabled).toBe(true);
    expect(routePanel().querySelector("fieldset")?.disabled).toBe(true);
  });
});

const IMPLEMENTATION_TEMPLATE = {
  id: "implementation",
  stage: { ...IMPLEMENT, key: "implementation", name: "Implementation", budget: 200_000 },
};

/** The Stage templates' list, and a template saved from a Stage answered as "saved-template". */
function templatesServed(url: string, init?: RequestInit): Response {
  if (!url.endsWith("/stage-templates")) return Response.json([]);
  if (init?.method === "POST") {
    const { stage } = JSON.parse(String(init.body)) as { stage: Stage };
    return Response.json({ id: "saved-template", stage });
  }
  const { position: _position, routes: _routes, ...stage } = IMPLEMENTATION_TEMPLATE.stage;
  return Response.json([{ ...IMPLEMENTATION_TEMPLATE, stage }]);
}

/** Lets the templates' list arrive. */
async function settled(): Promise<void> {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

function stageKeyed(key: string): Stage | undefined {
  return seen.stages.find((stage) => stage.key === key);
}

function stagePanel(name: string): HTMLElement {
  const panel = document.querySelector<HTMLElement>(`section[aria-label="${name}"]`);
  if (!panel) throw new Error(`No panel of ${name}.`);
  return panel;
}

describe("the flow editor's Stages linked to their Stage template", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        Promise.resolve(templatesServed(String(input), init)),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("links a Stage added from a template to a Pipeline's Stages, from Add a Stage and a route", async () => {
    await rendered();
    await press("Add a Stage");
    await settled();
    await press("Implementation");
    expect(stageKeyed("implementation")).toMatchObject({ templateId: "implementation" });

    await openTestsRoute();
    await press("Insert a Stage on this route", routePanel());
    await settled();
    // The menu's, as the canvas has a Stage of that name now.
    await press("Implementation", document.querySelector('[role="menu"]') ?? undefined);
    expect(stageKeyed("implementation-2")).toMatchObject({ templateId: "implementation" });
  });

  it("copies a template added to a Task's own Stages, never linked", async () => {
    await renderedTask({});
    await press("Add a Stage");
    await settled();
    await press("Implementation");
    expect(stageKeyed("implementation")).toBeDefined();
    expect(stageKeyed("implementation")).not.toHaveProperty("templateId");
  });

  it("shows how a linked Stage differs from its template, never by its name, takes a field back and unlinks", async () => {
    await rendered([{ ...IMPLEMENT, templateId: "implementation" }, TESTS, PUBLISH]);
    await press("Implement");
    await settled();
    expect(stagePanel("Implement").textContent).toContain(
      "Linked to the template Implementation · Differs in Budget",
    );

    await press("Take the template's");
    await press("Budget");
    expect(stageKeyed("implement")).toMatchObject({
      budget: 200_000,
      templateId: "implementation",
    });
    expect(stagePanel("Implement").textContent).toContain(
      "Linked to the template Implementation · Same as the template",
    );
    expect(buttonsNamed("Take the template's")).toEqual([]);

    await press("Unlink");
    expect(stageKeyed("implement")).not.toHaveProperty("templateId");
    expect(stageKeyed("implement")).toMatchObject({ budget: 200_000 });
    expect(stagePanel("Implement").textContent).not.toContain("Linked to the template");
  });

  it("draws no linked-template line on a Task's own Stages, which are copies", async () => {
    await mounted(
      <TaskHost
        stages={[{ ...IMPLEMENT, templateId: "implementation" }, TESTS, PUBLISH]}
        started={new Map()}
        problems={[]}
      />,
    );
    await press("Implement");
    await settled();
    expect(stagePanel("Implement").textContent).not.toContain("Linked to the template");
    expect(buttonsNamed("Unlink")).toEqual([]);
  });

  it("links a Pipeline's Stage saved as a template to the new template, a Task's Stage not", async () => {
    await rendered();
    await press("Implement");
    await press("More for Implement");
    await press("Save Implement as a template");
    await settled();
    expect(stageKeyed("implement")).toMatchObject({ templateId: "saved-template" });
    document.body.replaceChildren();

    await renderedTask({});
    await press("Implement");
    await press("More for Implement");
    await press("Save Implement as a template");
    await settled();
    expect(stageKeyed("implement")).not.toHaveProperty("templateId");
  });

  it("opens with the Stage the address names picked", async () => {
    await mounted(
      <OfficeFlowEditor
        stages={[IMPLEMENT, TESTS, PUBLISH]}
        onChange={() => {}}
        problems={[]}
        warnings={[]}
        roles={[]}
        duties={[]}
        options={{ knownRoles: [] } as unknown as RoleCardOptions}
        pickedStage="tests"
      />,
    );
    expect(stagePanel("Tests")).toBeDefined();
  });
});

/** A control in the canvas's toolbar, by its label. */
function tool(name: string): HTMLButtonElement {
  const toolbar = document.body.querySelector('[role="toolbar"][aria-label="Canvas"]');
  const button = [...(toolbar?.querySelectorAll("button") ?? [])].find(
    (each) => each.getAttribute("aria-label") === name,
  );
  if (!button) throw new Error(`No ${name} on the canvas.`);
  return button;
}

/** A faked layout size: `frame` for the canvas's frame, `content` for the Pipeline it shows, 0 for anything else. */
function sized(element: Element, frame: number, content: number): number {
  if (element.classList.contains("flow-viewport-frame")) return frame;
  if (element.classList.contains("flow-viewport-content")) return content;
  return 0;
}

describe("the flow editor's canvas, which pans and zooms", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([]))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("is the only view of the Pipeline, with no View switch", async () => {
    await rendered();
    expect(document.querySelector('[aria-label="Flow"]')).not.toBeNull();
    expect(document.querySelector('[role="group"][aria-label="View"]')).toBeNull();
    expect(buttonsNamed("List")).toEqual([]);
  });

  it("opens fitted, which without sizes is 100%, the largest, and steps out to 90% and back", async () => {
    await rendered();
    expect(tool("Zoom: 100%")).toBeTruthy();
    expect(tool("Zoom in").getAttribute("aria-disabled")).toBe("true");
    act(() => tool("Zoom out").click());
    expect(tool("Zoom: 90%")).toBeTruthy();
    act(() => tool("Zoom in").click());
    expect(tool("Zoom: 100%")).toBeTruthy();
  });

  it("opens with the whole Pipeline fitted, and the fit holds through a pick and a resize until a zoom by hand", async () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly read: () => void) {}
        observe(): void {
          resized.push(this.read);
        }
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    // jsdom lays nothing out: the frame is as wide as `frameWidth`, the Pipeline 1200 by 300.
    let frameWidth = 956;
    const spies = [
      vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (
        this: Element,
      ) {
        return sized(this, frameWidth, 0);
      }),
      vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (
        this: Element,
      ) {
        return sized(this, 400, 0);
      }),
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
        this: HTMLElement,
      ) {
        return sized(this, 0, 1200);
      }),
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
        this: HTMLElement,
      ) {
        return sized(this, 0, 300);
      }),
    ];
    try {
      await rendered();
      // (956 - 2 × 28) / 1200.
      expect(tool("Zoom: 75%")).toBeTruthy();
      act(() =>
        stageCard("tests").querySelector<HTMLButtonElement>(".flow-canvas-stage-pick")!.click(),
      );
      frameWidth = 656;
      act(() => resized.forEach((read) => read()));
      expect(tool("Zoom: 50%")).toBeTruthy();
      act(() => tool("Zoom in").click());
      frameWidth = 956;
      act(() => resized.forEach((read) => read()));
      expect(tool("Zoom: 67%")).toBeTruthy();
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });

  it("zooms with a plain scroll over the canvas, and pans with a sideways or Shift + scroll", async () => {
    const page = await rendered();
    const frame = page.querySelector(".flow-viewport-frame");
    if (!frame) throw new Error("No canvas frame.");
    const scrolled = (init: WheelEventInit): WheelEvent => {
      const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
      act(() => void frame.dispatchEvent(event));
      return event;
    };
    expect(scrolled({ deltaY: 100, shiftKey: true }).defaultPrevented).toBe(true);
    expect(scrolled({ deltaX: 100, deltaY: 10 }).defaultPrevented).toBe(true);
    expect(tool("Zoom: 100%")).toBeTruthy();
    expect(scrolled({ deltaY: 100 }).defaultPrevented).toBe(true);
    expect(buttonsNamed("Zoom: 100%")).toEqual([]);
    for (let step = 0; step < 4; step += 1) scrolled({ deltaY: -1000 });
    expect(tool("Zoom: 100%")).toBeTruthy();
    // Ctrl zooms whichever way the scroll leans, as a trackpad's pinch does.
    scrolled({ deltaX: 40, deltaY: 30, ctrlKey: true, shiftKey: true });
    expect(buttonsNamed("Zoom: 100%")).toEqual([]);
  });

  describe("with fingers on the canvas", () => {
    // jsdom lays nothing out: the frame is 400 wide, the Pipeline 1200 by 300, which fits at 29%.
    let layout: ReturnType<typeof vi.spyOn>[] = [];
    beforeEach(() => {
      layout = [
        vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (
          this: Element,
        ) {
          return sized(this, 400, 0);
        }),
        vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (
          this: Element,
        ) {
          return sized(this, 400, 0);
        }),
        vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
          this: HTMLElement,
        ) {
          return sized(this, 0, 1200);
        }),
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
          this: HTMLElement,
        ) {
          return sized(this, 0, 300);
        }),
      ];
    });
    afterEach(() => layout.forEach((spy) => spy.mockRestore()));

    it("zooms by two fingers around their middle, never past 100%", async () => {
      const page = await rendered();
      const frame = frameOf(page);
      expect(tool("Zoom: 29%")).toBeTruthy();
      finger(frame, "pointerdown", 1, 150, 100);
      finger(frame, "pointerdown", 2, 250, 100);
      const fitted = translation(page);
      const underMiddle = (200 - fitted.x) / fitted.zoom;
      // Twice as far apart, their middle moved from 200 to 250.
      finger(frame, "pointermove", 2, 350, 100);
      expect(tool("Zoom: 57%")).toBeTruthy();
      const zoomed = translation(page);
      expect((250 - zoomed.x) / zoomed.zoom).toBeCloseTo(underMiddle);
      // Far past 100%.
      finger(frame, "pointermove", 2, 3000, 100);
      expect(tool("Zoom: 100%")).toBeTruthy();
      finger(frame, "pointerup", 1, 150, 100);
      finger(frame, "pointerup", 2, 3000, 100);
    });

    it("pans on with the finger left when the other is lifted", async () => {
      const page = await rendered();
      const frame = frameOf(page);
      finger(frame, "pointerdown", 1, 150, 100);
      finger(frame, "pointerdown", 2, 250, 100);
      finger(frame, "pointermove", 2, 350, 100);
      finger(frame, "pointerup", 2, 350, 100);
      const lifted = translation(page);
      finger(frame, "pointermove", 1, 120, 100);
      expect(translation(page).x).toBe(lifted.x - 30);
      finger(frame, "pointerup", 1, 120, 100);
      // Moving on after the last one is lifted moves nothing.
      finger(frame, "pointermove", 1, 90, 100);
      expect(translation(page).x).toBe(lifted.x - 30);
    });

    it("pans by one finger on the empty canvas", async () => {
      const page = await rendered();
      const frame = frameOf(page);
      // Zoomed to 50%, the Pipeline is wider than the frame.
      act(() => tool("Zoom in").click());
      act(() => tool("Zoom in").click());
      const before = translation(page);
      finger(frame, "pointerdown", 1, 200, 100);
      finger(frame, "pointermove", 1, 170, 100);
      finger(frame, "pointerup", 1, 170, 100);
      expect(translation(page).x).toBe(before.x - 30);
    });
  });

  it("shows only each Stage's name under 60%", async () => {
    const page = await rendered();
    expect(page.querySelector(".flow-canvas--names-only")).toBeNull();
    // 90, 75, 67, then 50%.
    for (let step = 0; step < 4; step += 1) act(() => tool("Zoom out").click());
    expect(tool("Zoom: 50%")).toBeTruthy();
    expect(page.querySelector(".flow-canvas--names-only")).not.toBeNull();
    expect(page.querySelector(".flow-canvas-route-row")).toBeNull();
  });

  it("gives the editor the whole window in full screen, and Escape brings it back", async () => {
    const page = await rendered();
    act(() => tool("Full screen").click());
    const fullScreen = document.body.querySelector('[role="dialog"][aria-modal="true"]');
    expect(fullScreen?.querySelector(".flow-editor--full-screen")).not.toBeNull();
    expect(page.querySelector(".flow-editor")).toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(page.querySelector(".flow-editor:not(.flow-editor--full-screen)")).not.toBeNull();
  });

  it("moves a started Stage on the canvas, as positions are never locked", async () => {
    await renderedTask({ implement: "Done" });
    drag(stageCard("implement"), { x: 10, y: 10 }, { x: 10, y: 170 });
    expect(stageKeyed("implement")?.position).toEqual({ x: 0, y: 160 });
    expect(seen.stages.map(({ key }) => key)).toEqual(["implement", "tests", "publish"]);
  });
});

function stageCard(key: string): Element {
  const card = document.body.querySelector(`[data-flow-stage="${key}"]`);
  if (!card) throw new Error(`No ${key} on the canvas.`);
  return card;
}

/** A press on `target`, moved to `to` and let go there, with keys held as `held` says. */
function drag(
  target: Element,
  from: { x: number; y: number },
  to: { x: number; y: number },
  held: { altKey?: boolean; shiftKey?: boolean } = {},
): void {
  const at = (type: string, { x, y }: { x: number; y: number }) =>
    act(() => {
      target.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: x,
          clientY: y,
          ...held,
        }),
      );
    });
  at("pointerdown", from);
  at("pointermove", { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
  at("pointermove", to);
  at("pointerup", to);
}

/** Waits for `done`, as Auto-align lays out asynchronously. */
async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !done(); tries += 1) await settled();
}

/** Lets Auto-align's cards finish gliding (280ms), so nothing renders after the test. */
async function glided(): Promise<void> {
  await act(() => new Promise((resolve) => setTimeout(resolve, 320)));
}

function hint(): string {
  return document.querySelector(".flow-editor-hint")?.textContent ?? "";
}

describe("the flow editor's free placement", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([]))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("drops a dragged Stage where it was let go, snapped to the grid, the order kept", async () => {
    await rendered();
    // Tests from x 308 by 30: 338 rounds to the grid's 336; its top stays level with the others'.
    drag(stageCard("tests"), { x: 10, y: 10 }, { x: 40, y: 10 });
    expect(stageKeyed("tests")?.position).toEqual({ x: 336, y: 0 });
    expect(seen.stages.map(({ key }) => key)).toEqual(["implement", "tests", "publish"]);
    expect(seen.stages.find(({ key }) => key === "tests")?.routes).toEqual(TESTS.routes);
    // With Alt it goes exactly where it was let go.
    drag(stageCard("tests"), { x: 10, y: 10 }, { x: 13, y: 207 }, { altKey: true });
    expect(stageKeyed("tests")?.position).toEqual({ x: 339, y: 197 });
  });

  it("puts a Stage dropped on another beside it, saying so", async () => {
    await rendered();
    drag(stageCard("tests"), { x: 400, y: 10 }, { x: 100, y: 20 });
    const tests = stageKeyed("tests")?.position;
    // Never within 16 of Implement's card, 232 by 72 at the origin.
    expect(tests && (tests.x >= 248 || tests.y >= 88 || tests.y <= -88)).toBe(true);
    expect(hint()).toContain("Tests was put beside Implement, so it doesn't cover it.");
    expect(document.querySelector(".flow-canvas-landing")).toBeNull();
  });

  it("moves a picked Stage a grid step with Shift + an arrow; a plain arrow picks the next", async () => {
    await rendered();
    const pick = stageCard("tests").querySelector<HTMLButtonElement>(".flow-canvas-stage-pick")!;
    act(() => {
      pick.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true }),
      );
    });
    expect(stageKeyed("tests")?.position).toEqual({ x: 308, y: 16 });
    act(() => {
      pick.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(stageKeyed("tests")?.position).toEqual({ x: 308, y: 16 });
    expect(
      document.activeElement?.closest("[data-flow-stage]")?.getAttribute("data-flow-stage"),
    ).toBe("publish");
  });

  it("moves a Stage earlier or later in the order without moving it on the canvas", async () => {
    await rendered();
    await press("Tests");
    expect(buttonNamed("Move Tests earlier").title).toBe(
      "Earlier in the Pipeline's order; it stays where it is on the canvas",
    );
    await press("Move Tests earlier");
    expect(positionsOf(seen.stages)).toEqual([
      ["tests", 308, 0],
      ["implement", 0, 0],
      ["publish", 616, 0],
    ]);
    expect(hint()).toContain(
      "Tests is now 1 of 3 in the Pipeline's order; it stays where it is on the canvas.",
    );
    expect(hint()).toContain("The route from Implement to Tests now leads back.");
    expect(hint()).toContain("Walks now start at Tests.");
    expect(buttonNamed("Move Tests earlier").title).toBe("Tests is already first");
    expect(buttonsNamed("Move Tests up")).toEqual([]);
  });

  it("lays the Pipeline out with Auto-align, and one Undo puts every Stage back", async () => {
    const scattered = [
      { ...IMPLEMENT, position: { x: 500, y: 300 } },
      { ...TESTS, position: { x: -200, y: 40 } },
      { ...PUBLISH, position: { x: 90, y: -120 } },
    ];
    await rendered(scattered);
    await press("Auto-align");
    await until(() => hint().includes("Auto-align laid out"));
    const laid = positionsOf(seen.stages);
    expect(laid.map(([key]) => key)).toEqual(["implement", "tests", "publish"]);
    const xs = laid.map(([, x]) => x as number);
    expect(xs[0]! < xs[1]! && xs[1]! < xs[2]!).toBe(true);
    expect(hint()).toContain(
      "Auto-align laid out the 3 Stages from left to right in the Pipeline's order.",
    );
    await press("Undo");
    expect(positionsOf(seen.stages)).toEqual(positionsOf(scattered));
    expect(hint()).toContain("The Stages are back where they were before Auto-align.");
    expect(buttonsNamed("Undo")).toEqual([]);

    // Ctrl + Z does the same while the Undo is offered.
    await press("Auto-align");
    await until(() => hint().includes("Auto-align laid out"));
    expect(positionsOf(seen.stages)).toEqual(laid);
    act(() => {
      stageCard("tests").dispatchEvent(
        new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
      );
    });
    expect(positionsOf(seen.stages)).toEqual(positionsOf(scattered));
    await glided();
  });

  it("takes Auto-align's Undo away with the next edit", async () => {
    await rendered();
    await press("Auto-align");
    await until(() => hint().includes("Auto-align laid out"));
    expect(buttonsNamed("Undo")).toHaveLength(1);
    await press("Tests");
    expect(buttonsNamed("Undo")).toEqual([]);
    await glided();
  });

  it("speaks of no drop slots: dragging between or below a Stage is gone", async () => {
    await rendered();
    expect(hint()).toContain("Drag a Stage anywhere: it snaps to the grid and to other Stages");
    expect(hint()).not.toMatch(/between|below it|new column/);
  });
});

/** A Proposal's flow: shown read-only. */
function ReadOnlyHost(): ReactNode {
  const controls = useFlowEditorControls();
  return (
    <FlowEditor
      title="Stages and routes"
      summary="3 Stages"
      stages={[IMPLEMENT, TESTS, PUBLISH]}
      problems={[]}
      warnings={[]}
      whoWorks={() => "Developer"}
      readOnly
      controls={controls}
      panel={null}
    />
  );
}

function routeDrawing(): HTMLElement {
  const group = document.querySelector<HTMLElement>('[role="group"][aria-label="Route drawing"]');
  if (!group) throw new Error("No Route drawing switch.");
  return group;
}

/** How the canvas draws its routes. */
function drawnAs(): string | null | undefined {
  return document.querySelector('[aria-label="Flow"]')?.getAttribute("data-route-drawing");
}

describe("the flow editor's Route drawing switch", () => {
  const KEY = "the-office.flow-route-drawing";

  /** Clears the stored choice, and tells the page's store, as another tab clearing it would. */
  function forget(): void {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
  }

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([]))),
    );
    act(forget);
  });

  afterEach(() => {
    // Before the stubs go: the editors mounted so far follow the store, and draw again.
    act(forget);
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("offers Right angles, Curves and Straight lines in the head, Right angles chosen", async () => {
    await rendered();
    const choices = [...routeDrawing().querySelectorAll("button")];
    expect(choices.map(wordsOf)).toEqual(["Right angles", "Curves", "Straight lines"]);
    expect(choices.map((choice) => choice.getAttribute("aria-selected"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(drawnAs()).toBe("right-angles");
    // Before Auto-align.
    const head = document.querySelector(".flow-editor-head");
    const order = [...(head?.querySelectorAll("button") ?? [])].map(wordsOf);
    expect(order.indexOf("Straight lines")).toBeLessThan(order.indexOf("Auto-align"));
  });

  it("redraws the canvas by the choice, keeps it in this browser and reads it back", async () => {
    await rendered();
    const before = seen.stages;
    await press("Curves", routeDrawing());
    expect(drawnAs()).toBe("curves");
    await press("Straight lines", routeDrawing());
    expect(drawnAs()).toBe("straight-lines");
    expect(localStorage.getItem(KEY)).toBe("straight-lines");
    // Nothing about the Pipeline changes: it isn't edited.
    expect(seen.stages).toBe(before);

    document.body.replaceChildren();
    await rendered();
    expect(drawnAs()).toBe("straight-lines");
    expect(buttonNamed("Straight lines", routeDrawing()).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("draws Right angles for a stored value that isn't one of the three", async () => {
    await rendered();
    await press("Curves", routeDrawing());
    act(() => {
      localStorage.setItem(KEY, "zigzag");
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(drawnAs()).toBe("right-angles");
  });

  it("is shown on a read-only flow too", async () => {
    await mounted(<ReadOnlyHost />);
    expect(routeDrawing().querySelectorAll("button")).toHaveLength(3);
  });
});
