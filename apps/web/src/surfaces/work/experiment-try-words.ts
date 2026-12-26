import type {
  BetterScore,
  Experiment,
  ExperimentMeasured,
  ExperimentProgress,
  ExperimentTry,
  ExperimentTryResult,
} from "@the-office/contracts";
import { figureWords } from "./experiment-words.ts";

/** An Experiment with a try finished, under way or cut off; its scores all stand beside `start`'s. */
export interface TriedExperiment {
  readonly experiment: Experiment;
  /** The starting score. */
  readonly start: ExperimentMeasured;
  readonly progress: ExperimentProgress;
}

/** Undefined before its first try. */
export function triedExperiment(experiment: Experiment): TriedExperiment | undefined {
  const { start, progress } = experiment;
  if (!start?.score || !progress) return undefined;
  // The Thread stays when the Experiment ended during its first try, which is then in neither.
  const hasTry =
    progress.finished.length > 0 || progress.running !== null || progress.threadId !== null;
  if (!hasTry) return undefined;
  return { experiment, start: start.score, progress };
}

export const TRY_RESULT_NAMES: Readonly<Record<ExperimentTryResult, string>> = {
  kept: "Kept",
  undone: "Undone",
  "no-score": "No score",
};

interface TryMark {
  readonly words: string;
  readonly tone: "neutral" | "success" | "info";
}

/** What came of a try, or what is done with it now. */
export function tryMark({ state, result }: Pick<ExperimentTry, "state" | "result">): TryMark {
  if (result)
    return { words: TRY_RESULT_NAMES[result], tone: result === "kept" ? "success" : "neutral" };
  switch (state) {
    case "making":
      return { words: "Making", tone: "info" };
    case "scoring":
      return { words: "Scoring", tone: "info" };
    case "finished":
    case "not-finished":
      return { words: "Not finished", tone: "neutral" };
  }
}

/** Its change, or what stands in for it while the Agent gave none. */
export function tryChangeWords({ state, change }: Pick<ExperimentTry, "state" | "change">): string {
  if (change !== "") return change;
  return state === "making" ? "The Agent is making its change" : "No change was finished";
}

/** A score as it stands beside the start's: worked out, so rounded, though never its whole part. */
export function standingWords(value: number, unit: string): string {
  return figureWords({
    value: Math.abs(value) >= 1e5 ? Math.round(value) : Number(value.toPrecision(6)),
    unit,
  });
}

/** "−31.7%"; undefined from a start of 0, which nothing is a percentage of. */
export function differenceWords(value: number, start: number): string | undefined {
  if (start === 0) return undefined;
  const percent = Math.round(((value - start) / Math.abs(start)) * 1000) / 10;
  if (percent === 0) return "0%";
  const digits = Math.abs(percent).toLocaleString("en-US", { maximumFractionDigits: 1 });
  return `${percent < 0 ? "−" : "+"}${digits}%`;
}

export function isBetter(better: BetterScore, value: number, than: number): boolean {
  return better === "lower" ? value < than : value > than;
}

/** The words as a sentence, whether or not the Agent ended them with a full stop. */
export function asSentence(words: string): string {
  return /[.!?…]$/.test(words) ? words : `${words}.`;
}

/** The best score a try was held against: the last one kept before it, else the start's. */
export function bestBefore(
  number: number,
  { start, progress }: TriedExperiment,
): { readonly standing: number; readonly isStart: boolean } {
  const kept = progress.finished.findLast(
    (each) => each.number < number && each.result === "kept" && each.standing !== null,
  );
  return { standing: kept?.standing ?? start.value, isStart: !kept };
}

/** The spread, in percent, from which more runs per try are worth their time. */
const LARGE_SPREAD = 5;

/** Whether the score varies, what that costs, and from how much an improvement counts. */
export function scoreKindWords({ experiment, progress }: TriedExperiment): string {
  const { varying, spread, improvementNeeded } = progress;
  const kind = varying
    ? "The score varies, so the best is run again beside every try, which takes twice the time."
    : "The score is steady: runs of the same code gave the same.";
  const spreadDecides = varying && spread !== null && spread > experiment.smallestImprovement;
  const counts =
    improvementNeeded === 0
      ? "Any improvement counts."
      : `Counts from ${percentWords(improvementNeeded)}${spreadDecides ? ": runs of the same code differed by that much" : ""}.`;
  if (!varying || spread === null || spread < LARGE_SPREAD) return `${kind} ${counts}`;
  const lowered = spreadDecides ? "that" : `the ${percentWords(spread)} its runs differ by`;
  return `${kind} ${counts} More runs per try would lower ${lowered}.`;
}

function percentWords(percent: number): string {
  return `${percent.toLocaleString("en-US", { maximumSignificantDigits: 2 })}%`;
}

/** As the service reads one: not followed by more digits, so `1,234` is never read as 1. */
const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?![.,]?\d)`;

/** The line a score is read from, as the service reads it: the last with the label and a number. */
export function scoreLineIn(lines: readonly string[], label: string): number {
  const escaped = label.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`);
  const pattern = new RegExp(
    String.raw`(?<![\p{L}\p{N}_])${escaped}(?:\s*[:=]\s*|\s+)${NUMBER}`,
    "iu",
  );
  return lines.findLastIndex((line) => pattern.test(line));
}
