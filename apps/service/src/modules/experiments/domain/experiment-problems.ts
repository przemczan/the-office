import type { ExperimentSetup } from "./experiment.js";
import { pathProblem } from "./file-patterns.js";

/** What of the set-up can't work, and the field that settles it. */
export interface ExperimentProblem {
  readonly field: keyof ExperimentSetup;
  readonly reason: string;
}

/** One Daily cap of an engine with today's use, in tokens or in dollars. */
export interface DailyMeasure {
  readonly cap: number;
  readonly used: number;
}

/** The engine the tries would run on, by the measure that caps it, with its use now. */
export interface ExperimentEngine {
  readonly engineId: string;
  readonly name: string;
  readonly measure:
    | {
        readonly kind: "usage-windows";
        /** In %; undefined while it isn't read yet. */
        readonly fiveHour: number | undefined;
        readonly sevenDay: number | undefined;
      }
    | {
        readonly kind: "daily-cap";
        /** Undefined where no Daily cap is set. */
        readonly tokens: DailyMeasure | undefined;
        readonly dollars: DailyMeasure | undefined;
      };
}

export interface ExperimentProject {
  readonly id: string;
  readonly name: string;
  readonly commands: readonly {
    readonly key: string;
    readonly name: string;
    readonly commandLine: string;
  }[];
  /** Blank for none. */
  readonly installCommand: string;
  /** What the install reads, which no try may change. */
  readonly installInputs: readonly string[];
}

/** Who and what the tries would run with now. */
export interface ExperimentStaffing {
  /** Undefined while nobody fills the Role, or none is chosen. */
  readonly person: { readonly name: string; readonly editsFiles: boolean } | undefined;
  /** Undefined when the engine chosen isn't listed, or none is. */
  readonly engine: ExperimentEngine | undefined;
}

export interface ExperimentSurroundings {
  readonly project: ExperimentProject;
  readonly staffing: ExperimentStaffing;
}

/** Why the set-up can't be saved: every value given that can't work, never what is still missing. */
export function saveProblems(
  setup: ExperimentSetup,
  { project, staffing }: ExperimentSurroundings,
): ExperimentProblem[] {
  const problems: ExperimentProblem[] = [];
  const add = (field: keyof ExperimentSetup, reason: string) => problems.push({ field, reason });
  const checkCommand = (field: keyof ExperimentSetup, key: string | null) => {
    if (key === null || project.commands.some((command) => command.key === key)) return;
    add(field, `${project.name} has no command "${key}": choose one of its commands.`);
  };

  if (setup.title === "") add("title", "An Experiment needs a title.");
  checkCommand("scoreCommand", setup.scoreCommand);
  for (const key of setup.commandsBefore) checkCommand("commandsBefore", key);
  if (setup.scoreLabel === "") {
    add("scoreLabel", "The score needs the label it is printed after, such as score.");
  }
  for (const check of setup.checks) {
    checkCommand("checks", check.command);
    if (check.kind === "must-not-get-worse" && check.label === "") {
      add("checks", "A number that must not get worse needs the label it is printed after.");
    }
  }
  for (const field of ["filesThatMayChange", "lockedFiles"] as const) {
    for (const path of setup[field]) {
      const problem = pathProblem(path);
      if (problem) add(field, problem);
    }
  }
  if (setup.tries === null && setup.tokens === null) {
    add("tries", "The budget is empty: give a number of tries, of tokens, or both.");
  }
  if (setup.roleKey !== null && !staffing.person) {
    add("roleKey", `Nobody fills the Role ${setup.roleKey}: choose another person.`);
  }
  if (staffing.person?.editsFiles === false) {
    add(
      "roleKey",
      `${staffing.person.name} can't edit files: choose someone whose Role edits files.`,
    );
  }
  if (setup.engineId !== null && !staffing.engine) {
    add("engineId", "The engine isn't listed in Settings: choose another.");
  }
  return problems;
}

/** Why the set-up can't start, of what everyone reads: what can't work and what is missing. */
export function startProblems(
  setup: ExperimentSetup,
  surroundings: ExperimentSurroundings,
): ExperimentProblem[] {
  const { person, engine } = surroundings.staffing;
  const problems = saveProblems(setup, surroundings);
  const add = (field: keyof ExperimentSetup, reason: string) => problems.push({ field, reason });
  if (setup.goal === "") add("goal", "It has no goal: say what to make better.");
  if (setup.scoreCommand === null) add("scoreCommand", "It has no score command: choose one.");
  if (setup.filesThatMayChange.length === 0) {
    add("filesThatMayChange", "No file may change: name at least one path or pattern.");
  }
  if (setup.roleKey === null) add("roleKey", "Nobody makes the tries: choose a person.");
  if (person && !engine && setup.engineId === null) {
    add("engineId", "No engine is listed in Settings, so nobody can make the tries.");
  }
  if (setup.tokens === null && engine && isUncapped(engine)) {
    add(
      "tokens",
      `${engine.name} has no usage windows and no Daily cap, so only a budget in tokens would cap it: give one.`,
    );
  }
  return problems;
}

function isUncapped({ measure }: ExperimentEngine): boolean {
  return measure.kind === "daily-cap" && !measure.tokens && !measure.dollars;
}
