import type { ExperimentCheck } from "./experiment.js";
import { medianOf, readScore, type Score } from "./score.js";

/** A command of the Project, copied as the Experiment starts. */
export interface PlannedCommand {
  readonly name: string;
  readonly commandLine: string;
  /** Set on the Project's install command, which is skipped while what it installed still stands. */
  readonly isInstall?: true;
}

/** What scores a version of the code (spec 2.21, "The score command", "Checks"). */
export interface ScoringPlan {
  /** Run once first, in order: the install, then the commands before the score command. */
  readonly commandsBefore: readonly PlannedCommand[];
  readonly scoreCommand: PlannedCommand;
  readonly scoreLabel: string;
  readonly runs: number;
  readonly timeLimitMinutes: number;
  /** Each with its command; none for a number read from the score command's output. */
  readonly checks: readonly {
    readonly check: ExperimentCheck;
    readonly command: PlannedCommand | null;
  }[];
}

/** One command run of a scoring. */
export interface ScoringStep {
  readonly kind: "before" | "score" | "check";
  /** The place of its check in the plan; null for the other kinds. */
  readonly check: number | null;
  readonly command: PlannedCommand;
  /** Which run of the command it is, from 1, and of how many. */
  readonly run: number;
  readonly runs: number;
  readonly timeLimitMinutes: number;
}

/** A number a run printed: the score, or the number of the check at that place in the plan. */
export interface Reading extends Score {
  readonly check: number | null;
}

/** How a step's command ended. */
export interface StepEnd {
  readonly outcome: "passed" | "failed" | "could-not-run" | "timed-out";
  readonly exitCode: number | undefined;
  readonly output: string;
}

/** Where a scoring's commands run: a version of the code, checked out. */
export interface ScoringPlace {
  run(command: {
    readonly kind: ScoringStep["kind"];
    readonly commandLine: string;
    readonly timeoutMs: number;
    readonly signal: AbortSignal;
  }): Promise<Omit<StepEnd, "outcome"> & { readonly outcome: StepEnd["outcome"] | "stopped" }>;
  /** Told right after the install command passed, before anything else runs. */
  installed(): Promise<void>;
}

export interface StepFailure {
  readonly reason: string;
  /** The label no line of the output had; undefined when something else went wrong. */
  readonly labelNotFound?: string;
  /** The place in the plan of the check that failed; undefined when there is no score. */
  readonly check?: number;
}

/** What the runs of one number say together. */
export interface Measured extends Score {
  /** The highest less the lowest, in % of the median; null on a median of 0 the runs differ from. */
  readonly spread: number | null;
  readonly varying: boolean;
}

/** Two runs of the same code show whether the score varies (spec 2.21, "The start"). */
export const LEAST_RUNS_AT_THE_START = 2;

/** For the install and each command before the score command, whatever the score's own limit. */
const TIME_LIMIT_BEFORE_MINUTES = 30;

/** Every command the scoring of the start runs, in order. */
export function stepsOf(plan: ScoringPlan): ScoringStep[] {
  return [...scoreStepsOf(plan), ...checkStepsOf(plan, plan.runs)];
}

/** What gives the score alone: the commands before the score command, then its runs. */
export function scoreStepsOf(plan: ScoringPlan): ScoringStep[] {
  return [
    ...plan.commandsBefore.flatMap((command) =>
      repeated({ kind: "before", check: null, command }, 1, TIME_LIMIT_BEFORE_MINUTES),
    ),
    ...repeated(
      { kind: "score", check: null, command: plan.scoreCommand },
      plan.runs,
      plan.timeLimitMinutes,
    ),
  ];
}

/** The checks with a command of their own; one that prints a number runs `runs` times. */
export function checkStepsOf(plan: ScoringPlan, runs: number): ScoringStep[] {
  return plan.checks.flatMap(({ check, command }, index) =>
    command === null
      ? []
      : repeated(
          { kind: "check", check: index, command },
          check.kind === "must-pass" ? 1 : runs,
          plan.timeLimitMinutes,
        ),
  );
}

/** The start's plan as a try, or the best beside it, is scored by. */
export function planOfATry(
  plan: ScoringPlan,
  runsPerTry: number,
  { installStands }: { readonly installStands: boolean },
): ScoringPlan {
  const commandsBefore = plan.commandsBefore.filter(
    ({ isInstall }) => !(isInstall && installStands),
  );
  return { ...plan, runs: runsPerTry, commandsBefore };
}

/**
 * The numbers the step's output holds, or why it has none (spec 2.21, "When there is no score").
 * `earlier` are the readings before it, whose units these must keep.
 */
export function judgedStep(
  plan: ScoringPlan,
  step: ScoringStep,
  end: StepEnd,
  earlier: readonly Reading[],
): { readonly readings: readonly Reading[]; readonly failure?: StepFailure } {
  const ended = endedBadly(step, end);
  if (ended !== undefined) {
    return { readings: [], failure: { reason: ended, ...ofCheck(step.check) } };
  }
  const readings: Reading[] = [];
  for (const { check, label } of numbersIn(plan, step)) {
    const score = readScore(end.output, label);
    if (!score) {
      return {
        readings,
        failure: {
          reason: `Printed no line with “${label}” and a number.`,
          labelNotFound: label,
          ...ofCheck(check),
        },
      };
    }
    const first = earlier.find((reading) => reading.check === check);
    if (first && first.unit !== score.unit) {
      return {
        readings,
        failure: {
          reason: `Printed “${label}” in ${unitWords(score.unit)} after ${unitWords(first.unit)}, and the two can't be compared.`,
          ...ofCheck(check),
        },
      };
    }
    readings.push({ check, ...score });
  }
  return { readings };
}

/** The median of a number's readings with how much they differ; undefined while there is none. */
export function measured(readings: readonly Reading[], check: number | null): Measured | undefined {
  const own = readings.filter((reading) => reading.check === check);
  const [first] = own;
  if (!first) return undefined;
  const values = own.map(({ value }) => value);
  const value = medianOf(values);
  const difference = Math.max(...values) - Math.min(...values);
  const varying = difference > 0;
  const spread = !varying ? 0 : value === 0 ? null : (difference / Math.abs(value)) * 100;
  return { value, unit: first.unit, spread, varying };
}

/** How the plan's check at the place came out of the runs so far. */
export function checkResult(
  plan: ScoringPlan,
  place: number,
  runs: readonly {
    readonly step: ScoringStep;
    readonly end: { readonly readings: readonly Reading[]; readonly failed: boolean } | null;
  }[],
): "to-come" | "passed" | "failed" {
  const fromTheScore = plan.checks[place]?.command === null;
  const runsIt = (step: ScoringStep) =>
    fromTheScore ? step.kind === "score" : step.check === place;
  const own = runs.filter(({ step }) => runsIt(step));
  const failed = own.some(({ step, end }) => {
    if (!end?.failed) return false;
    // A failed run of the score command failed this check only when its number was the one missing.
    const missing = numbersIn(plan, step).find(
      ({ check }) => !end.readings.some((reading) => reading.check === check),
    );
    return !fromTheScore || missing?.check === place;
  });
  if (failed) return "failed";
  const passed = own.filter(({ end }) => end?.failed === false).length;
  return passed === stepsOf(plan).filter(runsIt).length ? "passed" : "to-come";
}

/** The failure's `check`, left out for the score's own. */
function ofCheck(check: number | null): Pick<StepFailure, "check"> {
  return check === null ? {} : { check };
}

function repeated(
  step: Pick<ScoringStep, "kind" | "check" | "command">,
  runs: number,
  timeLimitMinutes: number,
): ScoringStep[] {
  return Array.from({ length: runs }, (_, index) => ({
    ...step,
    run: index + 1,
    runs,
    timeLimitMinutes,
  }));
}

function endedBadly(step: ScoringStep, { outcome, exitCode }: StepEnd): string | undefined {
  switch (outcome) {
    case "passed":
      return undefined;
    case "failed":
      return `Exited with code ${exitCode ?? "unknown"}.`;
    case "timed-out":
      return `Ran out of its ${step.timeLimitMinutes} ${step.timeLimitMinutes === 1 ? "minute" : "minutes"}.`;
    case "could-not-run":
      return "Couldn't run.";
  }
}

function numbersIn(
  plan: ScoringPlan,
  step: ScoringStep,
): { readonly check: number | null; readonly label: string }[] {
  if (step.kind === "before") return [];
  const score = step.kind === "score" ? [{ check: null, label: plan.scoreLabel }] : [];
  const checks = plan.checks.flatMap(({ check, command }, index) => {
    if (check.kind === "must-pass") return [];
    const printedHere = step.kind === "score" ? command === null : step.check === index;
    return printedHere ? [{ check: index, label: check.label }] : [];
  });
  return [...score, ...checks];
}

function unitWords(unit: string): string {
  return unit === "" ? "no unit" : `“${unit}”`;
}
