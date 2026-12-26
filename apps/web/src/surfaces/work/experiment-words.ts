import type {
  BetterScore,
  Experiment,
  ExperimentCheck,
  ExperimentMeasured,
  ExperimentRefusal,
  ExperimentResult,
  ExperimentStart,
  ExperimentStartRun,
  ExperimentState,
  Project,
} from "@the-office/contracts";
import { RefusedAs } from "../../api/api-client.ts";
import { refusalReasons } from "../../shell/refusal-alert.tsx";
import { momentWords } from "../../shell/time.ts";
import { counted } from "../../shell/pipelines/pipeline-words.ts";

export const EXPERIMENTS_HEAD_LINE =
  "An Agent tries one change after another, and only what improves the score is kept.";
export const NO_EXPERIMENT_IN_PROJECTS_SHOWN = "No Experiment in the Projects shown.";
export const NEVER_STARTED = "Never started";
export const COULD_NOT_START = "It couldn't start";
export const NEXT_IN_TURN = "Waiting for its turn";
export const ONLY_USERS_SEE = "Only users see this part";
export const SAVED_AS_A_DRAFT = "Saved as a Draft.";
export const STARTED = "Started. The start is scored first.";
export const COPIED_AS_A_DRAFT = "Copied as a Draft.";

export const STATE_NAMES: Readonly<Record<ExperimentState, string>> = {
  draft: "Draft",
  running: "Running",
  held: "Held",
  paused: "Paused",
  ended: "Ended",
};

export const STATE_TONES: Readonly<Record<ExperimentState, "neutral" | "success" | "warning">> = {
  draft: "neutral",
  running: "success",
  held: "warning",
  paused: "warning",
  ended: "neutral",
};

export const RESULT_NAMES: Readonly<Record<ExperimentResult, string>> = {
  "better-found": "Better found",
  "nothing-better": "Nothing better",
  stopped: "Stopped",
  failed: "Failed",
};

export const RESULT_TONES: Readonly<Record<ExperimentResult, "neutral" | "success" | "danger">> = {
  "better-found": "success",
  "nothing-better": "neutral",
  stopped: "neutral",
  failed: "danger",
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

/** A number with its unit as a figure: "61.2 s", "84%". */
export function figureWords({
  value,
  unit,
}: {
  readonly value: number;
  readonly unit: string;
}): string {
  const digits = value.toLocaleString("en-US", { maximumSignificantDigits: 10 });
  return unit === "" || unit === "%" ? `${digits}${unit}` : `${digits} ${unit}`;
}

/** Why its last start failed: "Couldn't start: <reason>"; undefined when it didn't. */
export function couldNotStartWords(start: ExperimentStart | null): string | undefined {
  return start?.failure ? `Couldn't start: ${start.failure.reason}` : undefined;
}

/** A run by its command: "Unit tests", or "Unit tests, run 2" of several. */
export function runName({
  commandName: name,
  run,
  runs,
}: Pick<ExperimentStartRun, "commandName" | "run" | "runs">): string {
  return runs === 1 ? name : `${name}, run ${run}`;
}

/** What scoring the start does now: "Scoring the start, run 2 of 3". */
export function scoringWords(start: ExperimentStart | null): string {
  const running = start?.runs.find(({ state }) => state === "running");
  if (!running) return "Scoring the start";
  if (running.kind === "score") return `Scoring the start, run ${running.run} of ${running.runs}`;
  return `Scoring the start: ${runName(running)}`;
}

/** Whether the runs so far differed: "Varying: its runs differed by 4.1%". */
export function varyingWords({ varying, spread }: ExperimentMeasured): string {
  if (!varying) return "Steady: every run gave the same";
  if (spread === null) return "Varying: its runs differed";
  const percent = spread.toLocaleString("en-US", { maximumSignificantDigits: 2 });
  return `Varying: its runs differed by ${percent}%`;
}

/** What it is doing, in the list's one line. */
export function doingWords({
  state,
  start,
  heldBy,
  progress,
  finalCheckHasRun,
}: Experiment): string {
  switch (state) {
    case "draft":
      return couldNotStartWords(start) ?? NEVER_STARTED;
    case "running":
      return triesNowWords(progress) ?? startNowWords(start);
    case "held":
      return heldBy ?? NEXT_IN_TURN;
    case "ended":
      return progress?.end
        ? `Ended ${momentWords(progress.end.at)}${finalCheckHasRun ? ", the final check has run" : ""}`
        : STATE_NAMES.ended;
    case "paused":
      return STATE_NAMES.paused;
  }
}

/** What a Running one does with its tries: "Making try 17", or their final check; undefined before the first. */
export function triesNowWords(progress: Experiment["progress"]): string | undefined {
  if (progress?.inFinalCheck) return "Running the final check";
  if (progress?.running) {
    const { state, number } = progress.running;
    return `${state === "making" ? "Making" : "Scoring"} try ${number}`;
  }
  return progress && progress.finished.length > 0 ? "Between two tries" : undefined;
}

function startNowWords(start: ExperimentStart | null): string {
  return start?.scoredAt && start.score
    ? `The start is scored: ${figureWords(start.score)}`
    : scoringWords(start);
}

/** "16 of 24 tries", or "16 tries" with no budget in tries. */
export function triesSpentWords({ tries, progress }: Experiment): string {
  const done = progress?.finished.length ?? 0;
  return tries === null ? triesWords(done) : `${done} of ${triesWords(tries)}`;
}

export function triesWords(count: number): string {
  return counted(count, "try", "tries");
}

export function runsWords(runs: number, minutes: number): string {
  const times = runs === 1 ? "Once per try" : `${runs} times per try, the median counts`;
  return `${times}, at most ${minutes} min each`;
}

export function budgetWords({ tries, tokens }: Pick<Experiment, "tries" | "tokens">): string {
  const parts = [
    ...(tries === null ? [] : [triesWords(tries)]),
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
