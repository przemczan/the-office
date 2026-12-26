import type { BetterScore, ExperimentState } from "./experiment.js";
import type { FinishedTry } from "./experiment-try.js";
import type { FinalCheck } from "./final-check.js";
import type { Score } from "./score.js";
import type { ScoringPlan } from "./scoring.js";
import { isImproved } from "./try-comparison.js";

/** How many of the last kept tries the final check runs on (spec 2.21, "The final check"). */
const TRIES_FINALLY_CHECKED = 3;

/** The final check run on one version of the code, the users' alone as all of it is. */
export interface FinalCheckRun {
  /** A uuid, which names its checkout too. */
  readonly id: string;
  /** Null for the start. */
  readonly tryNumber: number | null;
  readonly commit: string;
  /** Null while it is to come. */
  readonly startedAt: Date | null;
  readonly endedAt: Date | null;
  readonly score: Score | null;
  /** Against the start's run beside it; null for the start, and while either has no score. */
  readonly holdsUp: boolean | null;
  readonly failure: FinalCheckFailure | null;
  /** The end of what its last command printed, the Project's secrets masked. */
  readonly output: string;
}

export interface FinalCheckFailure {
  readonly reason: string;
  /** Null when it failed outside of any command. */
  readonly commandLine: string | null;
  /** The label no line of the output had; null when something else went wrong. */
  readonly labelNotFound: string | null;
}

/** What came of an Experiment's final check so far. */
export interface FinalCheckRecord {
  /** The run that proves it works, as the Experiment starts; null before. */
  readonly atStart: FinalCheckRun | null;
  /** The start again, then the last kept tries; null while it wasn't run. */
  readonly atEnd: readonly FinalCheckRun[] | null;
  /** When a user asked for it on an ended Experiment; null once it is over. */
  readonly askedAt: Date | null;
}

export const NO_FINAL_CHECK_RUN: FinalCheckRecord = { atStart: null, atEnd: null, askedAt: null };

/** What the final check runs on a version: what runs before the score command, then its own. */
export function finalCheckPlan(
  { commandsBefore }: ScoringPlan,
  { commandLine, label, timeLimitMinutes }: FinalCheck,
): ScoringPlan {
  return {
    commandsBefore,
    scoreCommand: { name: "Final check", commandLine },
    scoreLabel: label,
    runs: 1,
    timeLimitMinutes,
    checks: [],
  };
}

export function runToCome(id: string, tryNumber: number | null, commit: string): FinalCheckRun {
  return {
    id,
    tryNumber,
    commit,
    startedAt: null,
    endedAt: null,
    score: null,
    holdsUp: null,
    failure: null,
    output: "",
  };
}

/** The kept tries the final check runs on, the last kept one first; none when none was kept. */
export function finallyChecked(finished: readonly FinishedTry[]): FinishedTry[] {
  return finished
    .filter(({ result }) => result === "kept")
    .slice(-TRIES_FINALLY_CHECKED)
    .toReversed();
}

/** Whether a try's final score is better than the start's, by however little. */
export function holdsUp(
  better: BetterScore,
  finalScore: number,
  startsFinalScore: number,
): boolean {
  return isImproved(better, finalScore, startsFinalScore, 0);
}

/** Why a user can't run it now, on an Experiment that has one; undefined when they can. */
export function whyNotRunAgain(
  state: ExperimentState,
  finished: readonly FinishedTry[],
  { atEnd, askedAt }: FinalCheckRecord,
): string | undefined {
  if (state !== "ended") return "The Experiment hasn't ended.";
  if (finallyChecked(finished).length === 0)
    return "No try was kept, so there is nothing to check.";
  if (askedAt !== null) return "Its final check is already under way.";
  // One that broke off has a run with no end.
  if (atEnd !== null && atEnd.every(({ endedAt, failure }) => endedAt !== null && !failure)) {
    return "Its final check has already run.";
  }
  return undefined;
}
