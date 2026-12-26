import { holdsNow, type Hold } from "./experiment-hold.js";
import type { ExperimentProject } from "./experiment-problems.js";
import type { TriesProgress } from "./experiment-try.js";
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
  readonly progress: Pick<TriesProgress, "hold" | "capLiftedUntil" | "endReason">;
}

/** What starting the set-up on the Project scores; throws when a command it names is gone. */
export function startingPlan(setup: ExperimentSetup, project: ExperimentProject): ScoringPlan {
  const commandOf = (key: string | null): PlannedCommand => {
    const command = project.commands.find((each) => each.key === key);
    if (!command) throw new Error(`${project.name} has no command "${key}".`);
    return { name: command.name, commandLine: command.commandLine };
  };
  const install = {
    name: "Install",
    commandLine: project.installCommand,
    isInstall: true,
  } as const;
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

export function startedAmong<
  Kept extends {
    readonly experiment: Experiment;
    readonly start: ExperimentStart | undefined;
    readonly progress: StartedExperiment["progress"];
  },
>(experiments: readonly Kept[]): StartedExperiment[] {
  return experiments.flatMap(({ experiment, start, progress }) =>
    start ? [{ experiment, start, progress }] : [],
  );
}

/** Those Running or Held, the one started first before the others. */
export function goingOnInOrder(started: readonly StartedExperiment[]): StartedExperiment[] {
  return started
    .filter(({ experiment }) => experiment.state === "running" || experiment.state === "held")
    .toSorted((one, other) => one.start.startedAt.getTime() - other.start.startedAt.getTime());
}

/** What holds the Experiment (spec 2.21, "States"); null while it isn't Held, or is next. */
export function holderOf(
  { experiment, progress }: Pick<StartedExperiment, "experiment" | "progress">,
  started: readonly StartedExperiment[],
  { alarmIsOn, now }: { readonly alarmIsOn: boolean; readonly now: Date },
): Hold | null {
  if (experiment.state !== "held") return null;
  if (alarmIsOn) return waitingFor("Held by the fire alarm");
  if (holdsNow(progress.hold, now)) return progress.hold;
  const first = goingOnInOrder(started).find((other) => !holdsNow(other.progress.hold, now));
  if (first && first.experiment.id !== experiment.id) {
    return waitingFor(`Waiting for ${first.experiment.title}, which started first`);
  }
  const running = started.find((other) => other.experiment.state === "running");
  return running ? waitingFor(`Waiting for ${running.experiment.title} to finish its try`) : null;
}

function waitingFor(reason: string): Hold {
  return { reason, until: null, heldFor: null };
}
