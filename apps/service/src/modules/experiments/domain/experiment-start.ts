import type { ExperimentProject } from "./experiment-problems.js";
import type { Experiment, ExperimentSetup } from "./experiment.js";
import {
  LEAST_RUNS_AT_THE_START,
  type PlannedCommand,
  type Reading,
  type ScoringPlan,
  type ScoringStep,
  type StepFailure,
} from "./scoring.js";

/** An Experiment's start (spec 2.21, "The start"): what it scores and how far it is. */
export interface ExperimentStart {
  readonly startedAt: Date;
  /** Its commands, copied as it was started. */
  readonly plan: ScoringPlan;
  /** The base branch's commit it scores; null until its scoring has fetched it. */
  readonly commit: string | null;
  readonly scoredAt: Date | null;
  readonly failure: StartFailure | null;
}

/** Why the start failed. */
export interface StartFailure extends StepFailure {
  /** The run that failed; null when it failed before any. */
  readonly runId: string | null;
}

/** One command run of a scoring, as kept; its output is read apart. */
export interface ScoringRun {
  readonly id: string;
  /** Its place among the plan's steps, from 0. */
  readonly position: number;
  readonly step: ScoringStep;
  readonly startedAt: Date;
  readonly end: ScoringRunEnd | null;
}

export interface ScoringRunEnd {
  readonly endedAt: Date;
  readonly exitCode: number | null;
  readonly readings: readonly Reading[];
  readonly failed: boolean;
}

/** An Experiment that was started, as the ones waiting for it are ordered. */
export interface StartedExperiment {
  readonly experiment: Experiment;
  readonly start: ExperimentStart;
}

/** What starting the set-up on the Project scores; throws when a command it names is gone. */
export function startingPlan(setup: ExperimentSetup, project: ExperimentProject): ScoringPlan {
  const commandOf = (key: string | null): PlannedCommand => {
    const command = project.commands.find((each) => each.key === key);
    if (!command) throw new Error(`${project.name} has no command "${key}".`);
    return { name: command.name, commandLine: command.commandLine };
  };
  const install = { name: "Install", commandLine: project.installCommand };
  return {
    commandsBefore: [
      ...(install.commandLine.trim() === "" ? [] : [install]),
      ...setup.commandsBefore.map(commandOf),
    ],
    scoreCommand: commandOf(setup.scoreCommand),
    scoreLabel: setup.scoreLabel,
    runs: Math.max(LEAST_RUNS_AT_THE_START, setup.runsPerTry),
    timeLimitMinutes: setup.timeLimitMinutes,
    checks: setup.checks.map((check) => ({
      check,
      command: check.command === null ? null : commandOf(check.command),
    })),
  };
}

export function startedAmong(
  experiments: readonly {
    readonly experiment: Experiment;
    readonly start: ExperimentStart | undefined;
  }[],
): StartedExperiment[] {
  return experiments.flatMap(({ experiment, start }) => (start ? [{ experiment, start }] : []));
}

/** The started ones whose start is still to be scored, the one started first on top. */
export function startsToScore(started: readonly StartedExperiment[]): StartedExperiment[] {
  return started
    .filter(
      ({ experiment, start }) =>
        (experiment.state === "running" || experiment.state === "held") && start.scoredAt === null,
    )
    .toSorted((one, other) => one.start.startedAt.getTime() - other.start.startedAt.getTime());
}

/** What holds the Experiment (spec 2.21, "States"); null while it isn't Held, or is next. */
export function holderOf(
  experiment: Experiment,
  started: readonly StartedExperiment[],
  alarmIsOn: boolean,
): string | null {
  if (experiment.state !== "held") return null;
  if (alarmIsOn) return "Held by the fire alarm";
  const [first] = startsToScore(started);
  if (!first || first.experiment.id === experiment.id) return null;
  return `Waiting for ${first.experiment.title}, which started first`;
}
