import type { StatsEstimatedTask, StatsEstimates } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { closePage, openPage, stubService, until } from "../../shell/page.fixtures.tsx";
import { EstimatesAgainstUsed } from "./estimates-against-used.tsx";

// jsdom has no layout, so nothing resizes.
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const idOf = (index: number): string =>
  `3f2a1b0c-4d5e-4f6a-8b7c-${String(index).padStart(12, "0")}`;

function task(
  index: number,
  title: string,
  [estimatedTokens, usedTokens]: readonly [number, number],
  basis: StatsEstimatedTask["basis"],
  pipelineId: string | null = "full",
): StatsEstimatedTask {
  return {
    taskId: idOf(index),
    title,
    projectId: "p1",
    pipelineId,
    estimatedTokens,
    usedTokens,
    basis,
  };
}

const LEARNT = { source: "history", tasks: 14 } as const;
const PLANNER = { source: "planner" } as const;

const ESTIMATES: StatsEstimates = {
  tasks: [
    task(1, "Show a Server's disk", [100_000, 460_000], PLANNER),
    task(2, "Name the person", [200_000, 210_000], LEARNT),
    task(3, "Search the Ideas", [1_000_000, 500_000], LEARNT, "quick"),
  ],
  leftOut: [
    { pipelineId: "full", startedBefore: 9, noEstimate: 4 },
    { pipelineId: "quick", startedBefore: 0, noEstimate: 1 },
  ],
  pipelines: [
    { id: "full", name: "Full with a Gate" },
    { id: "quick", name: null },
  ],
  keptSince: "2026-12-19T12:00:00.000Z",
};
const EMPTY: StatsEstimates = { ...ESTIMATES, tasks: [], leftOut: [], pipelines: [] };

const READ = "GET /api/stats/estimates?range=90d";

async function openBlock(answers: Parameters<typeof stubService>[0]) {
  const sent = stubService(answers);
  const { page } = await openPage("/stats", {
    stats: () => <EstimatesAgainstUsed className="" filter="all" />,
  });
  return { sent, page };
}

const answering = (body: unknown, status = 200) => ({ [READ]: () => ({ status, body }) });

const buttonOf = (page: HTMLElement, name: string): HTMLButtonElement | undefined =>
  [...page.querySelectorAll("button")].find((each) =>
    (each.getAttribute("aria-label") ?? each.textContent).includes(name),
  );
const panelOf = (page: HTMLElement): string =>
  page.querySelector("aside[aria-label='The picked Task']")?.textContent ?? "";

/** Chooses `value` in the select called `label`. */
function choose(page: HTMLElement, label: string, value: string): void {
  const select = page.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

afterEach(closePage);

describe("Estimates against tokens used", () => {
  it("shows a dot per Task, the one furthest from its estimate picked", async () => {
    const { page } = await openBlock(answering(ESTIMATES));
    await until(() => expect(page.querySelectorAll(".dots-chart-dot")).toHaveLength(3));

    expect(page.textContent).toContain("3 done Tasks");
    expect(page.textContent).toContain("Learnt from earlier Tasks: too few to say");
    const panel = panelOf(page);
    for (const words of [
      "Show a Server's disk",
      "1 of 3",
      "4.6 times its estimate",
      "Estimated100k",
      "Used460k",
      "The Planner's own, in the Plan",
      "PipelineFull with a Gate",
    ]) {
      expect(panel).toContain(words);
    }
    expect(page.querySelector("aside a")?.getAttribute("href")).toBe(`/tasks/${idOf(1)}`);
    expect(page.textContent).toContain("14 done Tasks aren't here: 9 started before 19 Dec 2026");
    expect(page.textContent).toContain("Used counts the Stage runs since the latest Start");
  });

  it("goes to a larger estimate from the panel and the arrow keys", async () => {
    const { page } = await openBlock(answering(ESTIMATES));
    await until(() => expect(panelOf(page)).toContain("1 of 3"));

    act(() => buttonOf(page, "A larger estimate")?.click());
    expect(panelOf(page)).toContain("Name the person");
    expect(panelOf(page)).toContain("Learnt from 14 earlier Tasks");
    act(() => {
      page
        .querySelector(".dots-chart")
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(panelOf(page)).toContain("Search the Ideas");
    expect(panelOf(page)).toContain("PipelineRemoved Pipeline");
  });

  it("narrows the Tasks and the ones left out to the Pipeline picked", async () => {
    const { page } = await openBlock(answering(ESTIMATES));
    await until(() => expect(panelOf(page)).toContain("1 of 3"));

    choose(page, "Pipeline", "quick");
    expect(page.textContent).toContain("1 done Task");
    expect(panelOf(page)).toContain("Search the Ideas");
    expect(page.textContent).toContain("1 done Task isn't here: it had no estimate.");
  });

  it("reads another range, and shows every Pipeline when it has none of the one picked", async () => {
    const [first] = ESTIMATES.tasks;
    const { sent, page } = await openBlock({
      ...answering(ESTIMATES),
      "GET /api/stats/estimates?range=30d": () => ({
        status: 200,
        body: { ...ESTIMATES, tasks: [first], pipelines: ESTIMATES.pipelines.slice(0, 1) },
      }),
    });
    await until(() => expect(panelOf(page)).toContain("1 of 3"));
    choose(page, "Pipeline", "quick");
    choose(page, "When the Tasks were Done", "30d");

    await until(() => expect(panelOf(page)).toContain("Show a Server's disk"));
    expect(sent.at(-1)?.request).toBe("GET /api/stats/estimates?range=30d");
    expect(page.querySelector<HTMLSelectElement>('select[aria-label="Pipeline"]')?.value).toBe("");
  });

  it("gives the same as a table, furthest over first", async () => {
    const { page } = await openBlock(answering(ESTIMATES));
    await until(() => expect(buttonOf(page, "Show as a table")).toBeDefined());
    act(() => buttonOf(page, "Show as a table")?.click());

    const rows = [...page.querySelectorAll("tbody tr")].map((row) =>
      [...row.querySelectorAll("td")].map((cell) => cell.textContent),
    );
    expect(rows).toEqual([
      ["Show a Server's disk", "4.6", "100k", "460k", "The Planner's own"],
      ["Name the person", "1.1", "200k", "210k", "Learnt"],
      ["Search the Ideas", "0.5", "1M", "500k", "Learnt"],
    ]);
  });

  it("says since when estimates are kept while there is none to compare", async () => {
    const { page } = await openBlock(answering(EMPTY));
    await until(() =>
      expect(page.textContent).toContain("No done Task has an estimate to compare yet"),
    );
    expect(page.textContent).toContain("since 19 Dec 2026");
    expect(buttonOf(page, "Show as a table")).toBeUndefined();
  });

  it("says when it couldn't be read, and tries again", async () => {
    let status = 400;
    const { page } = await openBlock({
      [READ]: () => ({ status, body: status === 200 ? ESTIMATES : { message: "No answer." } }),
    });
    await until(() => expect(page.textContent).toContain("Couldn't read the estimates"));

    status = 200;
    act(() => buttonOf(page, "Try again")?.click());
    await until(() => expect(panelOf(page)).toContain("1 of 3"));
  });
});
