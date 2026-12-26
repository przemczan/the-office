import {
  NEW_EXPERIMENT_SETUP,
  type Experiment,
  type ExperimentFinalCheck,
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
