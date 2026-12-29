import type { StatsEstimatedTask } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  emptyText,
  furthestFromEstimate,
  leftOutWords,
  timesItsEstimateWords,
  verdictOn,
} from "./estimates-words.ts";

const PLANNER = { source: "planner" } as const;
const LEARNT = { source: "history", tasks: 14 } as const;
// Noon, so the day is the same in any time zone the tests run in.
const KEPT_SINCE = "2026-12-19T12:00:00.000Z";

/** Tasks each estimated at 100k tokens, which used it so many times. */
function tasksOf(
  ratios: readonly number[],
  basis: StatsEstimatedTask["basis"] = PLANNER,
): StatsEstimatedTask[] {
  return ratios.map((ratio, index) => ({
    taskId: `task-${index}`,
    title: `Task ${index}`,
    projectId: "p1",
    pipelineId: null,
    estimatedTokens: 100_000,
    usedTokens: ratio * 100_000,
    basis,
  }));
}

describe("verdictOn", () => {
  it("goes by the median Task and counts those within half to double", () => {
    expect(verdictOn("planner", tasksOf([0.4, 0.5, 2, 2.1, 2.2, 4.6]))).toEqual({
      title: "The Planner's own: too low",
      text: "The median Task used 2 times its estimate. 2 of 6 came within half to double.",
    });
  });

  it.each([
    [0.79, "too high"],
    [0.8, "about right"],
    [1.25, "about right"],
    [1.26, "too low"],
  ])("calls a median of %s %s", (median, word) => {
    const { title } = verdictOn("history", tasksOf([0, 0, median, 9, 9], LEARNT));
    expect(title).toBe(`Learnt from earlier Tasks: ${word}`);
  });

  it("says a median of 1 in words", () => {
    expect(verdictOn("planner", tasksOf([1, 1, 1, 1, 1])).text).toBe(
      "The median Task used as much as estimated. 5 of 5 came within half to double.",
    );
  });

  it("takes 5 Tasks estimated its own way", () => {
    const tasks = [...tasksOf([1, 1, 1, 1]), ...tasksOf([1], LEARNT)];
    expect(verdictOn("planner", tasks)).toEqual({
      title: "The Planner's own: too few to say",
      text: "4 Tasks so far. It takes 5.",
    });
    expect(verdictOn("history", tasks).text).toBe("1 Task so far. It takes 5.");
  });
});

describe("furthestFromEstimate", () => {
  it("takes a Task as far under its estimate as over it", () => {
    expect(furthestFromEstimate(tasksOf([1.2, 0.2, 4]))).toBe(1);
    expect(furthestFromEstimate(tasksOf([1.2, 0.3, 4]))).toBe(2);
  });

  it("puts a Task that used nothing furthest", () => {
    expect(furthestFromEstimate(tasksOf([90, 0]))).toBe(1);
  });
});

describe("timesItsEstimateWords", () => {
  it.each([
    [4.6, "4.6 times its estimate"],
    [2, "2 times its estimate"],
    [0.42, "0.42 times its estimate"],
    [1.02, "As estimated"],
    [0.998, "As estimated"],
  ])("words %s as %s", (ratio, words) => expect(timesItsEstimateWords(ratio)).toBe(words));
});

describe("leftOutWords", () => {
  it("says how many are left out by each reason, and since when estimates are kept", () => {
    expect(leftOutWords({ startedBefore: 9, noEstimate: 5 }, KEPT_SINCE)).toBe(
      "14 done Tasks aren't here: 9 started before 19 Dec 2026, when The Office began keeping estimates, and 5 had no estimate.",
    );
  });

  it("names the one reason there is", () => {
    expect(leftOutWords({ startedBefore: 2, noEstimate: 0 }, KEPT_SINCE)).toBe(
      "2 done Tasks aren't here: they started before 19 Dec 2026, when The Office began keeping estimates.",
    );
    expect(leftOutWords({ startedBefore: 0, noEstimate: 1 }, KEPT_SINCE)).toBe(
      "1 done Task isn't here: it had no estimate.",
    );
    expect(leftOutWords({ startedBefore: 0, noEstimate: 0 }, KEPT_SINCE)).toBeUndefined();
  });
});

describe("emptyText", () => {
  it("says since when estimates are kept, once any is", () => {
    expect(emptyText(KEPT_SINCE)).toContain("since 19 Dec 2026.");
    expect(emptyText(null)).toContain("from its Start.");
  });
});
