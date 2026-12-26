import type {
  BetterScore,
  Experiment,
  ExperimentCheck,
  ExperimentRefusal,
  ExperimentState,
  Project,
} from "@the-office/contracts";
import { RefusedAs } from "../../api/api-client.ts";
import { refusalReasons } from "../../shell/refusal-alert.tsx";

export const EXPERIMENTS_HEAD_LINE =
  "An Agent tries one change after another, and only what improves the score is kept.";
export const NO_EXPERIMENT_IN_PROJECTS_SHOWN = "No Experiment in the Projects shown.";
export const NEVER_STARTED = "Never started";
export const ONLY_USERS_SEE = "Only users see this part";
export const SAVED_AS_A_DRAFT = "Saved as a Draft.";
export const COPIED_AS_A_DRAFT = "Copied as a Draft.";

export const STATE_NAMES: Readonly<Record<ExperimentState, string>> = {
  draft: "Draft",
  running: "Running",
  held: "Held",
  paused: "Paused",
  ended: "Ended",
};

export const BETTER_NAMES: Readonly<Record<BetterScore, string>> = {
  lower: "Lower",
  higher: "Higher",
};

export function setUpByWords({ setUpBy }: Experiment, day: string): string {
  return `Set up by ${setUpBy.name} on ${day}`;
}

/** A Project command by its name, or by its key once the Project no longer has it. */
export function commandName(project: Project | undefined, key: string): string {
  const command = project?.commands.find((each) => each.key === key);
  if (command) return command.name;
  return project ? `${key} (no longer in the Project)` : key;
}

export function checkWords(check: ExperimentCheck, project: Project | undefined): string {
  if (check.kind === "must-pass") return `${commandName(project, check.command)} must pass`;
  const { command, label, better, mayGetWorseBy } = check;
  const from = command === null ? "the score's output" : commandName(project, command);
  const allowance = mayGetWorseBy === 0 ? "" : ` by more than ${mayGetWorseBy}%`;
  return `“${label}” from ${from} must not get worse${allowance}; ${better} is better`;
}

export function runsWords(runs: number, minutes: number): string {
  const times = runs === 1 ? "Once per try" : `${runs} times per try, the median counts`;
  return `${times}, at most ${minutes} min each`;
}

export function budgetWords({ tries, tokens }: Pick<Experiment, "tries" | "tokens">): string {
  const parts = [
    ...(tries === null ? [] : [tries === 1 ? "1 try" : `${tries} tries`]),
    ...(tokens === null ? [] : [`${tokens.toLocaleString("en-US")} tokens`]),
  ];
  return parts.length === 0 ? "None" : parts.join(" or ");
}

export function filesNowWords(files: number): string {
  return `${files.toLocaleString("en-US")} ${files === 1 ? "file" : "files"} now`;
}

/** The service's refusal of a set-up or a final check; undefined for any other error. */
export function experimentRefusalOf(error: Error | null): ExperimentRefusal | undefined {
  if (!(error instanceof RefusedAs)) return undefined;
  return (error as RefusedAs<ExperimentRefusal>).refusal;
}

/** Every reason of a refusal, or what went wrong on the way. */
export function experimentReasons(error: Error): readonly string[] {
  return experimentRefusalOf(error)?.reasons ?? refusalReasons(error);
}
