import type {
  StatsEstimatedTask,
  StatsEstimates,
  StatsEstimatesRange,
  StatsLeftOutTasks,
} from "@the-office/contracts";
import { dayInYearOf } from "../../shell/time.ts";
import { plural, tasksWords } from "./stats-words.ts";

// The figures and words of Estimates against tokens used (spec 2.11.2).

export const ESTIMATES_AGAINST_USED = "Estimates against tokens used";
export const LOADING_ESTIMATES = "Loading the estimates…";
export const COULDNT_READ_ESTIMATES = "Couldn't read the estimates";

export const WHEN_DONE = "When the Tasks were Done";
export const ESTIMATES_RANGE_LABELS: Readonly<Record<StatsEstimatesRange, string>> = {
  "30d": "30 d",
  "90d": "90 d",
  all: "All",
};

export const PIPELINE = "Pipeline";
export const EVERY_PIPELINE = "Every Pipeline";
export const REMOVED_PIPELINE = "Removed Pipeline";
export const NO_PIPELINE = "None";

export const CHART_LABEL =
  "Each Task's estimated tokens against the tokens it used. Left and Right move between the Tasks.";
export const CHART_NOTE = "The dashed line is “as estimated”; the shaded band is half to double.";
export const ESTIMATED_TOKENS = "Estimated tokens";
export const TOKENS_USED = "Tokens used";
export const USED_MORE = "Used more than estimated";
export const USED_LESS = "Used less";
export const PICKED_TASK = "The picked Task";
export const SMALLER_ESTIMATE = "A smaller estimate";
export const LARGER_ESTIMATE = "A larger estimate";
export const OPEN_THE_TASK = "Open the Task";
export const TIMES_ITS_ESTIMATE = "Times its estimate";
export const ESTIMATED = "Estimated";
export const USED = "Used";
export const ESTIMATE = "Estimate";
export const NO_ESTIMATES_YET = "No done Task has an estimate to compare yet";
export const USED_COUNTS =
  "Used counts the Stage runs since the latest Start, not Planning or Consultations, which the estimate leaves out too.";

/** What the axes cover, before a Task needs more. */
export const AXES_COVER = { from: 50_000, to: 5_000_000 } as const;
/** A Task came within the band when it used from half of its estimate to double. */
export const BAND_FACTOR = 2;
/** How many Tasks a verdict takes. */
const VERDICT_TASKS = 5;
/** The median ratios within which the estimates are about right. */
const ABOUT_RIGHT = { from: 0.8, to: 1.25 } as const;

type EstimateSource = StatsEstimatedTask["basis"]["source"];

const SOURCE_NAMES: Readonly<Record<EstimateSource, string>> = {
  history: "Learnt from earlier Tasks",
  planner: "The Planner's own",
};

/** How a Task's estimate was made, in the table. */
export const SOURCE_LABELS: Readonly<Record<EstimateSource, string>> = {
  history: "Learnt",
  planner: "The Planner's own",
};

/** How many times its estimate a Task used: 1 is as estimated. */
export function ratioOf({
  usedTokens,
  estimatedTokens,
}: Pick<StatsEstimatedTask, "usedTokens" | "estimatedTokens">): number {
  return usedTokens / estimatedTokens;
}

/** The place of the Task furthest from its estimate, over or under it by as many times. */
export function furthestFromEstimate(tasks: readonly StatsEstimatedTask[]): number {
  const distances = tasks.map((task) => Math.abs(Math.log(ratioOf(task))));
  return Math.max(0, distances.indexOf(Math.max(...distances)));
}

/** "4.6", and "0.42" under 1. */
export function timesFigure(ratio: number): string {
  return String(Number(ratio.toFixed(ratio < 1 ? 2 : 1)));
}

export function timesItsEstimateWords(ratio: number): string {
  const times = timesFigure(ratio);
  return times === "1" ? "As estimated" : `${times} times its estimate`;
}

export function basisWords(basis: StatsEstimatedTask["basis"]): string {
  return basis.source === "history"
    ? `Learnt from ${plural(basis.tasks, "earlier Task", "earlier Tasks")}`
    : "The Planner's own, in the Plan";
}

export interface EstimatesVerdict {
  readonly title: string;
  readonly text: string;
}

/** Whether the estimates made one way are to be trusted, by the median Task. */
export function verdictOn(
  source: EstimateSource,
  tasks: readonly StatsEstimatedTask[],
): EstimatesVerdict {
  const ratios = tasks.filter(({ basis }) => basis.source === source).map(ratioOf);
  const name = SOURCE_NAMES[source];
  if (ratios.length < VERDICT_TASKS) {
    return {
      title: `${name}: too few to say`,
      text: `${tasksWords(ratios.length)} so far. It takes ${VERDICT_TASKS}.`,
    };
  }
  const median = medianOf(ratios);
  const within = ratios.filter((ratio) => ratio >= 1 / BAND_FACTOR && ratio <= BAND_FACTOR).length;
  const times = timesFigure(median);
  const used = times === "1" ? "as much as estimated" : `${times} times its estimate`;
  return {
    title: `${name}: ${verdictWord(median)}`,
    text: `The median Task used ${used}. ${within} of ${ratios.length} came within half to double.`,
  };
}

function verdictWord(median: number): string {
  if (median > ABOUT_RIGHT.to) return "too low";
  if (median < ABOUT_RIGHT.from) return "too high";
  return "about right";
}

function medianOf(values: readonly number[]): number {
  const sorted = values.toSorted((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/** The Tasks, and the ones left out, of one Pipeline; of every one when none is picked. */
export function ofPipeline(
  { tasks, leftOut }: StatsEstimates,
  pipelineId: string | undefined,
): {
  readonly tasks: readonly StatsEstimatedTask[];
  readonly startedBefore: number;
  readonly noEstimate: number;
} {
  const shown = (of: { readonly pipelineId: string | null }): boolean =>
    pipelineId === undefined || of.pipelineId === pipelineId;
  const without = leftOut.filter(shown);
  const sum = (why: "startedBefore" | "noEstimate"): number =>
    without.reduce((total, each) => total + each[why], 0);
  return {
    tasks: tasks.filter(shown),
    startedBefore: sum("startedBefore"),
    noEstimate: sum("noEstimate"),
  };
}

/** Which done Tasks aren't in the chart and why; undefined when none is left out. */
export function leftOutWords(
  { startedBefore, noEstimate }: Omit<StatsLeftOutTasks, "pipelineId">,
  keptSince: string | null,
): string | undefined {
  const count = startedBefore + noEstimate;
  if (count === 0) return undefined;
  const before =
    keptSince === null
      ? "started before The Office began keeping estimates"
      : `started before ${dayInYearOf(keptSince)}, when The Office began keeping estimates`;
  const lead = `${plural(count, "done Task isn't", "done Tasks aren't")} here:`;
  if (startedBefore > 0 && noEstimate > 0) {
    return `${lead} ${startedBefore} ${before}, and ${noEstimate} had no estimate.`;
  }
  const they = count === 1 ? "it" : "they";
  return `${lead} ${they} ${startedBefore > 0 ? before : "had no estimate"}.`;
}

export function emptyText(keptSince: string | null): string {
  const kept =
    keptSince === null
      ? "The Office keeps each Task's Usage estimate from its Start."
      : `The Office keeps each Task's Usage estimate since ${dayInYearOf(keptSince)}.`;
  return `${kept} A Task shows here once it is Done.`;
}
