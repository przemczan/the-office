import type { ExperimentSetup } from "./experiment.js";

/** A finished try's result (spec 2.21, "A try's result"). */
export type TryResult = "kept" | "undone" | "no-score";

/** How an Experiment ended (spec 2.21, "States"). */
export type ExperimentResult = "better-found" | "nothing-better" | "stopped" | "failed";

/** Tries in a row with no score after which the best is scored again (spec 2.21, "What ends it"). */
const NO_SCORE_IN_A_ROW = 3;

/** Tries in a row with nothing better after which the Agent starts afresh and looks elsewhere. */
const NOTHING_BETTER_FOR_A_FRESH_LOOK = 5;

/** How many of the finished tries, oldest first, came since the last kept one. */
export function nothingBetterInARow(results: readonly TryResult[]): number {
  return results.length - 1 - results.lastIndexOf("kept");
}

/** Why no further try begins; undefined while one may. */
export function whyNoMoreTries(
  { tries, tokens, endAfterNothingBetter }: ExperimentSetup,
  results: readonly TryResult[],
  tokensSpent: number,
): string | undefined {
  if (tries !== null && results.length >= tries) return "its budget in tries is spent";
  if (tokens !== null && tokensSpent >= tokens) return "its budget in tokens is spent";
  const inARow = nothingBetterInARow(results);
  if (endAfterNothingBetter !== null && inARow >= endAfterNothingBetter) {
    return `nothing better in ${inARow} ${inARow === 1 ? "try" : "tries"} in a row`;
  }
  return undefined;
}

/** Whether the last tries say that the command may be broken rather than the tries. */
export function bestIsToBeProvenAgain(results: readonly TryResult[]): boolean {
  const inARow = results.length - 1 - results.findLastIndex((result) => result !== "no-score");
  return inARow > 0 && inARow % NO_SCORE_IN_A_ROW === 0;
}

export function needsAFreshLook(results: readonly TryResult[]): boolean {
  const inARow = nothingBetterInARow(results);
  return inARow > 0 && inARow % NOTHING_BETTER_FOR_A_FRESH_LOOK === 0;
}

/** The result of one that ended by itself, or that finished its last try. */
export function resultOf(results: readonly TryResult[]): ExperimentResult {
  return results.includes("kept") ? "better-found" : "nothing-better";
}
