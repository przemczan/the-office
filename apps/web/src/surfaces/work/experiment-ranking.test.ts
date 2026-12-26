import { expect, it } from "vitest";
import { canBecomeTask, firstOpenTry, rankedTries, triesInOrder } from "./experiment-ranking.ts";
import { triedExperiment, type TriedExperiment } from "./experiment-try-words.ts";
import {
  aFinalCheckAnswer,
  aFinalRun,
  anExperiment,
  aProgress,
  aStart,
  aTry,
} from "./experiment.fixtures.ts";

const TRIES = [
  aTry(1, { standing: 9 }),
  aTry(2, { standing: null, result: "no-score" }),
  aTry(3, { standing: 7, result: "undone" }),
  aTry(4, { standing: 11, result: "undone" }),
  aTry(5, { standing: 8 }),
  aTry(6, { standing: null, result: null, state: "making" }),
];
const END = {
  at: "2026-11-10T13:00:00.000Z",
  result: "better-found",
  reason: "its budget is spent",
  agentsWords: null,
} as const;

function tried(
  better: "lower" | "higher",
  progress: Parameters<typeof aProgress>[0] = {},
): TriedExperiment {
  const experiment = anExperiment(1, { better, start: aStart(), progress: aProgress(progress) });
  const made = triedExperiment(experiment);
  if (!made) throw new Error("It has tries.");
  return made;
}

function numbers(better: "lower" | "higher"): (number | "start")[] {
  return triesInOrder(tried(better), TRIES, "ranking").map((each) =>
    each === "start" ? each : each.number,
  );
}

it("ranks by score whichever is better, only what beat the start above it", () => {
  expect(numbers("lower")).toEqual([3, 5, 1, "start", 4, 2, 6]);
  expect(numbers("higher")).toEqual(["start", 4, 1, 5, 3, 2, 6]);
  expect(rankedTries(tried("lower"), TRIES)).toHaveLength(5);
});

it("opens the best place while it goes on, and the best kept try that holds up once ended", () => {
  expect(firstOpenTry(tried("lower"), TRIES, undefined)).toBe(3);
  const ended = tried("lower", { end: END });
  expect(firstOpenTry(ended, TRIES, undefined)).toBe(5);
  const onlyTheFirst = [aFinalRun(5, { holdsUp: false }), aFinalRun(1, { holdsUp: true })];
  expect(firstOpenTry(ended, TRIES, aFinalCheckAnswer({ atEnd: onlyTheFirst }))).toBe(1);
  const none = [aFinalRun(5, { holdsUp: false }), aFinalRun(1, { holdsUp: false })];
  expect(firstOpenTry(ended, TRIES, aFinalCheckAnswer({ atEnd: none }))).toBe(5);
});

it("makes a Task only from a try with a score, whether kept or undone", () => {
  expect(canBecomeTask(aTry(1))).toBe(true);
  expect(canBecomeTask(aTry(2, { result: "undone", why: "Didn't beat 8.8 s." }))).toBe(true);
  const unscored = { result: "undone", score: null, standing: null } as const;
  expect(canBecomeTask(aTry(3, { ...unscored, why: "Changed nothing." }))).toBe(false);
});
