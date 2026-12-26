import {
  EXPERIMENT_BOUNDS,
  NEW_EXPERIMENT_SETUP,
  type BetterScore,
  type Experiment,
  type ExperimentCheck,
  type ExperimentFinalCheck,
  type ExperimentProblem,
  type ExperimentSetup,
  type Project,
} from "@the-office/contracts";

/** A check as the window edits it: what it must do can be switched without losing what is written. */
export interface CheckDraft {
  /** Its row's in the window alone. */
  readonly id: string;
  readonly kind: ExperimentCheck["kind"];
  /** A command's key; blank for none, or for the score command's output. */
  readonly command: string;
  readonly label: string;
  readonly better: BetterScore;
  readonly mayGetWorseBy: string;
}

export interface FinalCheckDraft {
  readonly on: boolean;
  readonly commandLine: string;
  readonly dataFolder: string;
  readonly label: string;
  readonly better: BetterScore;
  readonly timeLimitMinutes: string;
}

const NUMBER_FIELDS = [
  "runsPerTry",
  "timeLimitMinutes",
  "smallestImprovement",
  "tries",
  "tokens",
  "endAfterNothingBetter",
] as const;
type NumberField = (typeof NUMBER_FIELDS)[number];

/** The set-up as the window edits it: its numbers as they are typed. */
export type ExperimentDraft = Omit<ExperimentSetup, NumberField | "checks"> & {
  readonly [field in NumberField]: string;
} & {
  /** Blank while none is chosen. */
  readonly projectId: string;
  readonly checks: readonly CheckDraft[];
  readonly endsAfterNothingBetter: boolean;
  readonly finalCheck: FinalCheckDraft;
};

/** What each field was refused for: the set-up's by their own names, the others by the keys here. */
export type FieldErrors = Readonly<Record<string, string | undefined>>;

export type CheckField = "command" | "label" | "mayGetWorseBy";

/** A field of one check, as the errors name it. */
export function checkFieldKey(checkId: string, field: CheckField): string {
  return `check ${checkId} ${field}`;
}

export const FINAL_CHECK_TIME_LIMIT = "final check time limit";

const NEW_FINAL_CHECK: FinalCheckDraft = {
  on: false,
  commandLine: "",
  dataFolder: "",
  label: "score",
  better: "lower",
  timeLimitMinutes: "30",
};

export function newCheck(): CheckDraft {
  return {
    id: crypto.randomUUID(),
    kind: "must-pass",
    command: "",
    label: "",
    better: "lower",
    mayGetWorseBy: "0",
  };
}

/** A new Experiment's, made by `roleKey`, who holds Implements. */
export function newExperimentDraft(projectId: string, roleKey: string | null): ExperimentDraft {
  return draftOf(
    projectId,
    {
      ...NEW_EXPERIMENT_SETUP,
      title: "",
      commandsBefore: [],
      checks: [],
      filesThatMayChange: [],
      lockedFiles: [],
      roleKey,
    },
    null,
  );
}

export function experimentDraftOf(
  experiment: Experiment,
  finalCheck: ExperimentFinalCheck | null,
): ExperimentDraft {
  return draftOf(experiment.projectId, experiment, finalCheck);
}

function draftOf(
  projectId: string,
  setup: ExperimentSetup,
  finalCheck: ExperimentFinalCheck | null,
): ExperimentDraft {
  return {
    projectId,
    title: setup.title,
    goal: setup.goal,
    scoreCommand: setup.scoreCommand,
    commandsBefore: setup.commandsBefore,
    scoreLabel: setup.scoreLabel,
    better: setup.better,
    runsPerTry: String(setup.runsPerTry),
    timeLimitMinutes: String(setup.timeLimitMinutes),
    smallestImprovement: String(setup.smallestImprovement),
    checks: setup.checks.map(checkDraftOf),
    filesThatMayChange: setup.filesThatMayChange,
    lockedFiles: setup.lockedFiles,
    tries: setup.tries === null ? "" : String(setup.tries),
    tokens: setup.tokens === null ? "" : String(setup.tokens),
    endsAfterNothingBetter: setup.endAfterNothingBetter !== null,
    endAfterNothingBetter: String(
      setup.endAfterNothingBetter ?? NEW_EXPERIMENT_SETUP.endAfterNothingBetter,
    ),
    roleKey: setup.roleKey,
    engineId: setup.engineId,
    usageCap: setup.usageCap,
    finalCheck: finalCheck
      ? {
          ...finalCheck,
          on: true,
          dataFolder: finalCheck.dataFolder ?? "",
          timeLimitMinutes: String(finalCheck.timeLimitMinutes),
        }
      : NEW_FINAL_CHECK,
  };
}

function checkDraftOf(check: ExperimentCheck): CheckDraft {
  if (check.kind === "must-pass") return { ...newCheck(), command: check.command };
  return {
    ...newCheck(),
    ...check,
    command: check.command ?? "",
    mayGetWorseBy: String(check.mayGetWorseBy),
  };
}

/** The draft in another Project: the commands it has no key of are taken out. */
export function inProject(draft: ExperimentDraft, project: Project): ExperimentDraft {
  const has = (key: string | null): boolean => project.commands.some((each) => each.key === key);
  return {
    ...draft,
    projectId: project.id,
    scoreCommand: has(draft.scoreCommand) ? draft.scoreCommand : null,
    commandsBefore: draft.commandsBefore.filter(has),
    checks: draft.checks.map((check) => (has(check.command) ? check : { ...check, command: "" })),
  };
}

export interface ReadDraft {
  readonly setup: ExperimentSetup;
  /** Null while it is switched off. */
  readonly finalCheck: ExperimentFinalCheck | null;
}

/**
 * The draft as the service takes it, or what it couldn't: numbers that aren't or are out of bounds,
 * and what has no choice made. Everything else is the service's to refuse.
 */
export function readDraft(
  draft: ExperimentDraft,
): { readonly read: ReadDraft } | { readonly errors: FieldErrors } {
  const errors: Record<string, string> = {};
  if (draft.projectId === "") errors["projectId"] = "Choose a Project.";
  const numberOf = (key: string, name: string, text: string, rule: NumberRule): number => {
    const value = readNumber(text, rule);
    if (value === undefined) errors[key] = `${name} ${boundsWords(rule)}.`;
    return value ?? 0;
  };
  const optionalNumberOf = (key: "tries" | "tokens", name: string): number | null =>
    draft[key].trim() === ""
      ? null
      : numberOf(key, name, draft[key], { ...EXPERIMENT_BOUNDS[key], whole: true });
  const timeLimit = { ...EXPERIMENT_BOUNDS.timeLimitMinutes, whole: true };
  const checks = draft.checks.map((check): ExperimentCheck => {
    if (check.kind === "must-pass") {
      if (check.command === "") errors[checkFieldKey(check.id, "command")] = "Choose a command.";
      return { kind: check.kind, command: check.command };
    }
    return {
      kind: check.kind,
      command: check.command === "" ? null : check.command,
      label: check.label,
      better: check.better,
      mayGetWorseBy: numberOf(
        checkFieldKey(check.id, "mayGetWorseBy"),
        "How much worse",
        check.mayGetWorseBy,
        EXPERIMENT_BOUNDS.mayGetWorseBy,
      ),
    };
  });
  const setup: ExperimentSetup = {
    title: draft.title,
    goal: draft.goal,
    scoreCommand: draft.scoreCommand,
    commandsBefore: draft.commandsBefore,
    scoreLabel: draft.scoreLabel,
    better: draft.better,
    runsPerTry: numberOf("runsPerTry", "Runs per try", draft.runsPerTry, {
      ...EXPERIMENT_BOUNDS.runsPerTry,
      whole: true,
    }),
    timeLimitMinutes: numberOf(
      "timeLimitMinutes",
      "The minutes of a run",
      draft.timeLimitMinutes,
      timeLimit,
    ),
    smallestImprovement: numberOf(
      "smallestImprovement",
      "The smallest improvement",
      draft.smallestImprovement,
      EXPERIMENT_BOUNDS.smallestImprovement,
    ),
    checks,
    filesThatMayChange: draft.filesThatMayChange,
    lockedFiles: draft.lockedFiles,
    tries: optionalNumberOf("tries", "Tries"),
    tokens: optionalNumberOf("tokens", "Tokens"),
    endAfterNothingBetter: draft.endsAfterNothingBetter
      ? numberOf("endAfterNothingBetter", "Tries in a row", draft.endAfterNothingBetter, {
          ...EXPERIMENT_BOUNDS.endAfterNothingBetter,
          whole: true,
        })
      : null,
    roleKey: draft.roleKey,
    engineId: draft.engineId,
    usageCap: draft.usageCap,
  };
  const { on, commandLine, dataFolder, label, better, timeLimitMinutes } = draft.finalCheck;
  const finalCheck: ExperimentFinalCheck | null = on
    ? {
        commandLine,
        better,
        label,
        timeLimitMinutes: numberOf(
          FINAL_CHECK_TIME_LIMIT,
          "The minutes of a run",
          timeLimitMinutes,
          timeLimit,
        ),
        dataFolder: dataFolder.trim() === "" ? null : dataFolder,
      }
    : null;
  return Object.keys(errors).length > 0 ? { errors } : { read: { setup, finalCheck } };
}

interface NumberRule {
  readonly min: number;
  readonly max?: number;
  readonly whole?: boolean;
}

function readNumber(text: string, { min, max, whole }: NumberRule): number | undefined {
  const value = numberIn(text.trim());
  if (value === undefined) return undefined;
  if (whole && !Number.isSafeInteger(value)) return undefined;
  return value < min || (max !== undefined && value > max) ? undefined : value;
}

/** Thousands set apart by commas or spaces, as in "1,500" and "3 000 000". */
const IN_THOUSANDS = /^[1-9]\d{0,2}([\s,]\d{3})+$/;

/** The number written; a comma that sets no thousands apart is the decimal one, so "1,5" is 1.5. */
function numberIn(text: string): number | undefined {
  const plain = IN_THOUSANDS.test(text) ? text.replaceAll(/[\s,]/g, "") : text.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : undefined;
}

function boundsWords({ min, max, whole }: NumberRule): string {
  const from = min.toLocaleString("en-US");
  const number = whole ? "a whole number" : "a number";
  return max === undefined
    ? `must be ${number}, at least ${from}`
    : `must be ${number} from ${from} to ${max.toLocaleString("en-US")}`;
}

/** The fields whose value isn't the one the window opened with. */
export function changedSetup(
  opened: ExperimentDraft,
  setup: ExperimentSetup,
): Partial<ExperimentSetup> {
  const before = readDraft(opened);
  if ("errors" in before) return setup;
  return Object.fromEntries(
    Object.entries(setup).filter(
      ([field, value]) => !sameValue(value, before.read.setup[field as keyof ExperimentSetup]),
    ),
  );
}

/** Whether the final check is written as it was; `readDraft` gives both in the same order. */
export function sameFinalCheck(
  opened: ExperimentDraft,
  finalCheck: ExperimentFinalCheck | null,
): boolean {
  const before = readDraft(opened);
  return "errors" in before
    ? !opened.finalCheck.on && finalCheck === null
    : sameValue(before.read.finalCheck, finalCheck);
}

function sameValue(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** The service's reasons under the fields they are about. */
export function errorsOf(problems: readonly ExperimentProblem[]): FieldErrors {
  const errors: Record<string, string> = {};
  for (const { field, reason } of problems) {
    const earlier = errors[field];
    errors[field] = earlier === undefined ? reason : `${earlier} ${reason}`;
  }
  return errors;
}
