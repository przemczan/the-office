import type { BetterScore, ExperimentCheck } from "./experiment.js";
import type { Measured } from "./scoring.js";

// How a try is held against the best (spec 2.21, "Comparing a try").

/** By how much a try must beat the best, in % of the best's score. */
export function improvementNeeded(
  smallestImprovement: number,
  { varying, spread }: Pick<Measured, "varying" | "spread">,
): number {
  return varying ? Math.max(smallestImprovement, spread ?? 0) : smallestImprovement;
}

/** Whether `score` beats `best` by at least `needed` %; on a best of 0 any improvement counts. */
export function isImproved(
  better: BetterScore,
  score: number,
  best: number,
  needed: number,
): boolean {
  const gain = -worsening(better, score, best);
  return gain > 0 && gain >= (Math.abs(best) * needed) / 100;
}

/**
 * A score as it would stand beside the start: scaled by how the best, measured beside it, differs
 * from its own standing score; by the difference when any of them isn't above zero.
 */
export function standingScore(
  score: number,
  best: { readonly standing: number; readonly beside: number },
): number {
  // Exactly the score itself on a steady best, which scaling would round.
  if (best.standing === best.beside) return score;
  const allAboveZero = score > 0 && best.standing > 0 && best.beside > 0;
  return allAboveZero
    ? (score * best.standing) / best.beside
    : score + (best.standing - best.beside);
}

/** Whether a check's number is worse than at the start by more than it may be. */
export function gotWorse(
  check: Extract<ExperimentCheck, { kind: "must-not-get-worse" }>,
  value: number,
  atStart: Measured,
): boolean {
  const allowed = improvementNeeded(check.mayGetWorseBy, atStart);
  return worsening(check.better, value, atStart.value) > (Math.abs(atStart.value) * allowed) / 100;
}

/** How much worse `value` is than `reference`; below 0 when it is better. */
function worsening(better: BetterScore, value: number, reference: number): number {
  return better === "lower" ? value - reference : reference - value;
}
