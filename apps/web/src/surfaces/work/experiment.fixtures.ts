import {
  NEW_EXPERIMENT_SETUP,
  type Experiment,
  type ExperimentFinalCheck,
  type ExperimentStart,
  type ExperimentStartRun,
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
    cannotStart: [],
    heldBy: null,
    start: null,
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
