import {
  NEW_EXPERIMENT_SETUP,
  type Experiment,
  type ExperimentFinalCheck,
  type ExperimentFinalCheckAnswer,
  type ExperimentFinalCheckRun,
  type ExperimentProgress,
  type ExperimentStart,
  type ExperimentStartRun,
  type ExperimentTry,
  type ExperimentTryDetail,
  type ExperimentTryRun,
  type Project,
} from "@the-office/contracts";
import { aProject } from "../../shell/work/publish-a-branch.fixtures.ts";

/** An id for the n-th Experiment of a test. */
export const eid = (n: number): string =>
  `7b2d3c4e-5f6a-4b7c-9d8e-0f1a2b3c4d${String(n).padStart(2, "0")}`;

export function anExperiment(n: number, fields: Partial<Experiment> = {}): Experiment {
  return {
    ...NEW_EXPERIMENT_SETUP,
    commandsBefore: [],
    checks: [],
    filesThatMayChange: ["src/**"],
    lockedFiles: [],
    title: `Experiment ${n}`,
    goal: "Quote faster",
    scoreCommand: "bench",
    roleKey: "developer",
    id: eid(n),
    projectId: "billing",
    state: "draft",
    setUpBy: { name: "Ann Lee" },
    createdAt: "2026-11-10T09:00:00.000Z",
    changedAt: "2026-11-10T09:00:00.000Z",
    personName: "Ada",
    engine: null,
    hasFinalCheck: false,
    finalCheckHasRun: false,
    cannotStart: [],
    heldBy: null,
    heldUntil: null,
    heldFor: null,
    gaveWay: 0,
    start: null,
    progress: null,
    ...fields,
  };
}

export function aFinalCheck(fields: Partial<ExperimentFinalCheck> = {}): ExperimentFinalCheck {
  return {
    commandLine: "node hidden.ts",
    better: "lower",
    label: "score",
    timeLimitMinutes: 30,
    dataFolder: null,
    ...fields,
  };
}

/** A Project with the commands `keys`, each named by its key. */
export function aProjectWithCommands(id: string, name: string, keys: readonly string[]): Project {
  return {
    ...aProject(id, name),
    commands: keys.map((key) => ({
      key,
      name: key,
      kind: "test",
      commandLine: `npm run ${key}`,
      rerunCommandLine: "",
    })),
  };
}

/** The start of an Experiment whose score command ran twice, with one check after it. */
export function aStart(fields: Partial<ExperimentStart> = {}): ExperimentStart {
  return {
    startedAt: "2026-11-10T10:00:00.000Z",
    commit: "c0ffee00112233",
    scoredAt: "2026-11-10T10:05:00.000Z",
    runs: [aRun(1, { run: 1, runs: 2 }), aRun(2, { run: 2, runs: 2 })],
    score: { value: 11, unit: "s", spread: 18.2, varying: true },
    checks: [
      {
        check: { kind: "must-pass", command: "test" },
        commandName: "test",
        state: "passed",
        number: null,
      },
    ],
    failure: null,
    ...fields,
  };
}

/** The n-th run of a start: the score command's, done with a score of 9 + n seconds. */
export function aRun(n: number, fields: Partial<ExperimentStartRun> = {}): ExperimentStartRun {
  return {
    id: eid(50 + n),
    kind: "score",
    check: null,
    commandName: "bench",
    commandLine: "npm run bench",
    run: n,
    runs: 1,
    state: "done",
    startedAt: "2026-11-10T10:01:00.000Z",
    endedAt: "2026-11-10T10:02:00.000Z",
    exitCode: 0,
    readings: [{ check: null, value: 9 + n, unit: "s" }],
    ...fields,
  };
}

/** Three finished tries of one started with `aStart`: try 1 kept, try 2 undone, try 3 no score. */
export function aProgress(fields: Partial<ExperimentProgress> = {}): ExperimentProgress {
  return {
    threadId: eid(80),
    finished: [
      { number: 1, result: "kept", standing: 8.8 },
      { number: 2, result: "undone", standing: 9.9 },
      { number: 3, result: "no-score", standing: null },
    ],
    running: null,
    best: { number: 1, change: "Cache the prices", standing: 8.8 },
    nothingBetterInARow: 2,
    varying: true,
    spread: 18.2,
    improvementNeeded: 18.2,
    tokensSpent: 1_100_000,
    stopAfterTry: false,
    inFinalCheck: false,
    end: null,
    ...fields,
  };
}

/** The n-th try, kept at 8.8 s beside the start's 11. */
export function aTry(n: number, fields: Partial<ExperimentTry> = {}): ExperimentTry {
  return {
    number: n,
    state: "finished",
    result: "kept",
    startedAt: "2026-11-10T11:00:00.000Z",
    finishedAt: "2026-11-10T11:20:00.000Z",
    change: "Cache the prices",
    reason: "Every basket reads them again.",
    why: null,
    score: { value: 9.6, unit: "s", spread: 2, varying: true },
    best: { value: 12, unit: "s", spread: 2, varying: true },
    standing: 8.8,
    checks: [{ state: "passed", number: null }],
    task: null,
    ...fields,
  };
}

/** The tries `aProgress` counts. */
export function threeTries(): ExperimentTry[] {
  return [
    aTry(1),
    aTry(2, {
      result: "undone",
      change: "Sort the baskets first",
      why: "Didn't beat 8.8 s.",
      standing: 9.9,
      checks: [],
    }),
    aTry(3, {
      result: "no-score",
      change: "Quote in parallel",
      why: "Exited with code 1.",
      score: null,
      standing: null,
      checks: [],
    }),
  ];
}

/** The try as its page reads it: scored in one run, beside the best's. */
export function tryDetail(made: ExperimentTry): ExperimentTryDetail {
  return { ...made, runs: [aTryRun(60, true), aTryRun(61, false)] };
}

function aTryRun(n: number, ofBest: boolean): ExperimentTryRun {
  const { value, unit } = ofBest ? { value: 12, unit: "s" } : { value: 9.6, unit: "s" };
  return {
    ...aRun(1),
    id: eid(n),
    ofBest,
    state: "done",
    startedAt: "2026-11-10T11:10:00.000Z",
    readings: [{ check: null, value, unit }],
  };
}

/** The final check as its own route answers it: none, and never run. */
export function aFinalCheckAnswer(
  fields: Partial<ExperimentFinalCheckAnswer> = {},
): ExperimentFinalCheckAnswer {
  return {
    finalCheck: null,
    problems: [],
    atStart: null,
    atEnd: null,
    isAskedFor: false,
    canRun: false,
    ...fields,
  };
}

/** The final check done on a try, or on the start for null, at 20 s. */
export function aFinalRun(
  tryNumber: number | null,
  fields: Partial<ExperimentFinalCheckRun> = {},
): ExperimentFinalCheckRun {
  return {
    id: eid(70 + (tryNumber ?? 0)),
    tryNumber,
    state: "done",
    startedAt: "2026-11-10T12:00:00.000Z",
    endedAt: "2026-11-10T12:10:00.000Z",
    score: { value: 20, unit: "s" },
    holdsUp: tryNumber === null ? null : true,
    failure: null,
    ...fields,
  };
}
