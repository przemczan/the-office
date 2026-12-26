import type { ExperimentCheck, ExperimentSetup } from "./experiment.js";
import { measured, type Measured, type Reading, type ScoringPlan } from "./scoring.js";
import { gotWorse, improvementNeeded, isImproved, standingScore } from "./try-comparison.js";

// What a scored try comes to (spec 2.21, "Comparing a try", "Checks").

/** How a check of a try came out, in the order of the plan's checks. */
export interface TryCheck {
  readonly state: "passed" | "failed" | "no-worse" | "got-worse" | "not-run";
  /** Its number in the try; null for a check that must pass, or while there is none. */
  readonly number: Measured | null;
}

/** What the try is held against. */
export interface HeldAgainst {
  /** The best's score as measured: beside the try while the score varies, else as kept. */
  readonly best: Pick<Measured, "value" | "unit">;
  /** The best's score as it stands beside the start. */
  readonly bestStanding: number;
  readonly varying: boolean;
  readonly spread: number | null;
}

export type ScoreJudgement =
  | { readonly improved: true; readonly standing: number }
  | { readonly improved: false; readonly standing: number; readonly why: string };

/** Whether the try's score beats the best's by enough, and why not. */
export function judgedScore(
  { better, smallestImprovement }: Pick<ExperimentSetup, "better" | "smallestImprovement">,
  score: Measured,
  against: HeldAgainst,
): ScoreJudgement {
  const { best, bestStanding } = against;
  const standing = standingScore(score.value, { standing: bestStanding, beside: best.value });
  const needed = improvementNeeded(smallestImprovement, against);
  if (isImproved(better, score.value, best.value, needed)) return { improved: true, standing };
  const figures = `${figure(score)} against the best's ${figure(best)}`;
  const why = isImproved(better, score.value, best.value, 0)
    ? `The score improved by less than the ${rounded(needed)}% that counts: ${figures}.`
    : `The score didn't improve: ${figures}.`;
  return { improved: false, standing, why };
}

/**
 * The checks' results from the try's readings, `checksRan` telling whether those with a command of
 * their own ran, and `failed` the place of the one that failed; `why` names the first that fails it.
 */
export function judgedChecks(
  plan: ScoringPlan,
  readings: readonly Reading[],
  atStart: readonly Reading[],
  { checksRan, failed }: { readonly checksRan: boolean; readonly failed?: number | undefined },
): { readonly checks: readonly TryCheck[]; readonly why?: string } {
  const checks = plan.checks.map(({ check, command }, place): TryCheck => {
    const number = measured(readings, place) ?? null;
    if (place === failed) return { state: "failed", number };
    // Nothing runs after the one that failed.
    const ran = command === null || (checksRan && (failed === undefined || place < failed));
    if (!ran) return { state: "not-run", number: null };
    if (check.kind === "must-pass") return { state: "passed", number: null };
    const start = measured(atStart, place);
    if (!number || !start) return { state: "not-run", number };
    return { state: gotWorse(check, number.value, start) ? "got-worse" : "no-worse", number };
  });
  const place = checks.findIndex(({ state }) => state === "failed" || state === "got-worse");
  const [planned, result] = [plan.checks[place], checks[place]];
  if (!planned || !result) return { checks };
  const name = nameOf(planned.check, planned.command?.name);
  const start = measured(atStart, place);
  const why =
    result.state === "failed"
      ? `The check ${name} didn't pass.`
      : `The check ${name} got worse: ${start ? figure(start) : "?"} → ${result.number ? figure(result.number) : "?"}.`;
  return { checks, why };
}

function nameOf(check: ExperimentCheck, commandName: string | undefined): string {
  return `“${check.kind === "must-pass" ? (commandName ?? check.command) : check.label}”`;
}

function figure({ value, unit }: Pick<Measured, "value" | "unit">): string {
  return `${rounded(value)}${unit}`;
}

/** To four significant digits, as many as tell two scores apart, and never fewer whole ones. */
function rounded(value: number): number {
  return Math.abs(value) >= 1000 ? Math.round(value) : Number(value.toPrecision(4));
}
