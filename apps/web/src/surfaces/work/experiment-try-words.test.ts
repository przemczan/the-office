import { expect, it } from "vitest";
import {
  scoreKindWords,
  scoreLineIn,
  standingWords,
  triedExperiment,
  type TriedExperiment,
} from "./experiment-try-words.ts";
import { anExperiment, aProgress, aStart } from "./experiment.fixtures.ts";

function tried(
  progress: Parameters<typeof aProgress>[0],
  smallestImprovement = 1,
): TriedExperiment {
  const experiment = anExperiment(1, {
    state: "running",
    smallestImprovement,
    start: aStart(),
    progress: aProgress(progress),
  });
  const shown = triedExperiment(experiment);
  if (!shown) throw new Error("It has tries.");
  return shown;
}

it.each([
  [1_234_567.89, "1,234,568"],
  [0.123456789, "0.123457"],
  [41.8, "41.8"],
])("rounds %d to %s, never its whole part", (value, words) => {
  expect(standingWords(value, "")).toBe(words);
});

it.each([
  {
    why: "a spread that decides",
    shown: tried({}),
    words:
      "Counts from 18%: runs of the same code differed by that much. More runs per try would lower that.",
  },
  {
    why: "a large spread under the smallest improvement",
    shown: tried({ spread: 6, improvementNeeded: 10 }, 10),
    words: "Counts from 10%. More runs per try would lower the 6% its runs differ by.",
  },
  {
    why: "a small spread",
    shown: tried({ spread: 4.1, improvementNeeded: 4.1 }),
    words: "Counts from 4.1%: runs of the same code differed by that much.",
  },
])("says what a varying score costs with $why", ({ shown, words }) => {
  expect(scoreKindWords(shown)).toBe(
    `The score varies, so the best is run again beside every try, which takes twice the time. ${words}`,
  );
});

it("finds the line the service read, past one whose number it doesn't read", () => {
  expect(scoreLineIn(["score: 12.5s", "score: 1,234", "score: 1.2.3"], "score")).toBe(0);
  expect(scoreLineIn(["score: 1", "Score = .5e3 ms", "underscore 2"], "score")).toBe(1);
});
