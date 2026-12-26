import { ExperimentRefused } from "./experiment-refused.js";

export type BetterScore = "lower" | "higher";

/** Something a kept try mustn't make worse (spec 2.21, "Checks"). */
export type ExperimentCheck =
  | { readonly kind: "must-pass"; readonly command: string }
  | {
      readonly kind: "must-not-get-worse";
      /** Null reads the number from the score command's output. */
      readonly command: string | null;
      readonly label: string;
      readonly better: BetterScore;
      /** In %. */
      readonly mayGetWorseBy: number;
    };

/** The set-up everyone reads (spec 2.21, "Experiment"); the final check is kept apart. */
export interface ExperimentSetup {
  readonly title: string;
  readonly goal: string;
  readonly scoreCommand: string | null;
  readonly commandsBefore: readonly string[];
  readonly scoreLabel: string;
  readonly better: BetterScore;
  readonly runsPerTry: number;
  readonly timeLimitMinutes: number;
  /** In %. */
  readonly smallestImprovement: number;
  readonly checks: readonly ExperimentCheck[];
  readonly filesThatMayChange: readonly string[];
  readonly lockedFiles: readonly string[];
  /** The budget; null for no limit in tries, or in tokens. */
  readonly tries: number | null;
  readonly tokens: number | null;
  readonly endAfterNothingBetter: number | null;
  readonly roleKey: string | null;
  /** Null for the person's own in the Project. */
  readonly engineId: string | null;
  readonly usageCap: {
    readonly fiveHour: number;
    readonly sevenDay: number;
    readonly dailyCap: number;
  };
}

export type ExperimentState = "draft" | "running" | "held" | "paused" | "ended";

/** Who set an Experiment up, as they were named then. */
export type SetUpBy =
  | { readonly kind: "user"; readonly userId: string; readonly name: string }
  | { readonly kind: "person"; readonly roleKey: string; readonly name: string };

export interface Experiment extends ExperimentSetup {
  readonly id: string;
  readonly projectId: string;
  readonly state: ExperimentState;
  readonly setUpBy: SetUpBy;
  readonly createdAt: Date;
  readonly changedAt: Date;
}

/** Refused unless it is a Draft, the only state its set-up changes in (spec 2.21, "States"). */
export function refuseUnlessDraft({ state }: Experiment): void {
  if (state === "draft") return;
  throw new ExperimentRefused([
    "It has started, so its set-up can't be changed: copy the set-up to make a new Draft.",
  ]);
}

/** The Experiment with its set-up changed; the same Experiment when nothing changes. */
export function changedExperiment(
  experiment: Experiment,
  changes: Partial<ExperimentSetup>,
  now: Date,
): Experiment {
  refuseUnlessDraft(experiment);
  const setup = writtenSetup({ ...setupOf(experiment), ...changes });
  if (changedFields(setupOf(experiment), setup).length === 0) return experiment;
  return { ...experiment, ...setup, changedAt: now };
}

export function setupOf(setup: ExperimentSetup): ExperimentSetup {
  return {
    title: setup.title,
    goal: setup.goal,
    scoreCommand: setup.scoreCommand,
    commandsBefore: setup.commandsBefore,
    scoreLabel: setup.scoreLabel,
    better: setup.better,
    runsPerTry: setup.runsPerTry,
    timeLimitMinutes: setup.timeLimitMinutes,
    smallestImprovement: setup.smallestImprovement,
    checks: setup.checks,
    filesThatMayChange: setup.filesThatMayChange,
    lockedFiles: setup.lockedFiles,
    tries: setup.tries,
    tokens: setup.tokens,
    endAfterNothingBetter: setup.endAfterNothingBetter,
    roleKey: setup.roleKey,
    engineId: setup.engineId,
    usageCap: setup.usageCap,
  };
}

/** The set-up as kept: texts trimmed, blank paths left out and each path once. */
export function writtenSetup(setup: ExperimentSetup): ExperimentSetup {
  return {
    ...setup,
    title: setup.title.trim(),
    goal: setup.goal.trim(),
    scoreLabel: setup.scoreLabel.trim(),
    checks: setup.checks.map((check) =>
      check.kind === "must-pass" ? check : { ...check, label: check.label.trim() },
    ),
    filesThatMayChange: writtenPaths(setup.filesThatMayChange),
    lockedFiles: writtenPaths(setup.lockedFiles),
  };
}

/** The fields whose values differ between two set-ups. */
export function changedFields(
  before: ExperimentSetup,
  after: ExperimentSetup,
): (keyof ExperimentSetup)[] {
  return (Object.keys(setupOf(after)) as (keyof ExperimentSetup)[]).filter(
    (field) => !same(before[field], after[field]),
  );
}

function writtenPaths(paths: readonly string[]): string[] {
  return [...new Set(paths.map((path) => path.trim()).filter((path) => path !== ""))];
}

/** Whether two values of plain data hold the same, whatever the order of their keys. */
function same(one: unknown, other: unknown): boolean {
  if (typeof one !== "object" || typeof other !== "object" || one === null || other === null) {
    return one === other;
  }
  const left = Object.entries(one);
  const right = new Map(Object.entries(other));
  return (
    left.length === right.size &&
    left.every(([key, value]) => right.has(key) && same(value, right.get(key)))
  );
}
