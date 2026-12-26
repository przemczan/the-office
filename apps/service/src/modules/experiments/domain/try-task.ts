import { ExperimentRefused } from "./experiment-refused.js";
import type { ExperimentStart, ScoringRun } from "./experiment-start.js";
import { finishedAmong, type Try } from "./experiment-try.js";
import type { Experiment } from "./experiment.js";
import { scoreWords } from "./score.js";
import { measured } from "./scoring.js";

// A Task made from a try (spec 2.21, "A Task from a try").

/** The states of a Task, as its board names them. */
export type TaskStateOfTry =
  | "shaping"
  | "backlog"
  | "planning"
  | "ready"
  | "in-progress"
  | "waiting-on-you"
  | "paused"
  | "parked"
  | "done"
  | "dropped";

/** A Task made from one of an Experiment's tries. */
export interface TaskOfTry {
  readonly id: string;
  readonly title: string;
  readonly state: TaskStateOfTry;
  /** The try's number. */
  readonly number: number;
  readonly createdAt: Date;
}

/** What a Task made from a try says of it, to be changed first. */
export interface TaskWords {
  readonly title: string;
  readonly description: string;
}

/** A Task's title is one line of at most this many characters. */
const TITLE_CHARACTERS = 120;

const COMMIT_CHARACTERS = 7;

/** The try's Task: the newest that isn't Dropped, else the newest; undefined for none. */
export function taskOfTry(tasks: readonly TaskOfTry[], number: number): TaskOfTry | undefined {
  const newestFirst = tasks
    .filter((task) => task.number === number)
    .toSorted((one, other) => other.createdAt.getTime() - one.createdAt.getTime());
  return newestFirst.find(({ state }) => state !== "dropped") ?? newestFirst[0];
}

/** A try with a score, and the versions its Task's branch starts with. */
export interface TryToTake {
  readonly made: Try;
  readonly startedFrom: string;
  readonly commit: string;
}

/** Refused for a try with no score. */
export function tryToTake(made: Try, start: ExperimentStart | undefined): TryToTake {
  const { result, score, commit } = made;
  const hasScore = (result === "kept" || result === "undone") && score !== null;
  if (!hasScore || !commit || !start?.commit) {
    throw new ExperimentRefused([`Try ${made.number} has no score, so no Task is made from it.`]);
  }
  return { made, startedFrom: start.commit, commit };
}

/** Refused while the try has a Task that isn't Dropped. */
export function refuseSecondTask(made: Try, tasks: readonly TaskOfTry[]): void {
  const task = taskOfTry(tasks, made.number);
  if (!task || task.state === "dropped") return;
  throw new ExperimentRefused([
    `Try ${made.number} has a Task already, "${task.title}" (Task ${task.id}): another can be made once that one is Dropped.`,
  ]);
}

/** The tries kept before it, whose changes its own holds too. */
export function keptBefore(made: Try, tries: readonly Try[]): readonly Try[] {
  return finishedAmong(tries).filter(
    ({ result, number }) => result === "kept" && number < made.number,
  );
}

/** The Title and the Description filled in; nothing in them tells of a final check. */
export function taskWords(
  { id, title, goal }: Experiment,
  { made, startedFrom }: TryToTake,
  {
    startRuns,
    tries,
  }: { readonly startRuns: readonly ScoringRun[]; readonly tries: readonly Try[] },
): TaskWords {
  const change = made.change.trim();
  const before = keptBefore(made, tries);
  const paragraphs = [
    goal.trim(),
    `The Experiment [${title.replace(/[[\]\\]/g, "\\$&")}](/work/experiments/${id}) scored this change ${scoresWords(made, startRuns)}.`,
    `The change (try ${made.number}): ${change}`,
    made.reason.trim(),
    before.length === 0
      ? ""
      : `It also holds, from earlier tries:\n${before.map((each) => `- Try ${each.number}: ${each.change.trim()}`).join("\n")}`,
    `Measured on the base branch at commit ${startedFrom.slice(0, COMMIT_CHARACTERS)}, where the Experiment started.`,
  ];
  return {
    title: titleOf(change) || `Try ${made.number} of ${title}`.slice(0, TITLE_CHARACTERS),
    description: paragraphs.filter((paragraph) => paragraph !== "").join("\n\n"),
  };
}

/** "13.5s, from 19.8s at the start (31.8% lower)". */
function scoresWords({ score, standing }: Try, startRuns: readonly ScoringRun[]): string {
  const start = measured(
    startRuns.flatMap(({ end }) => end?.readings ?? []),
    null,
  );
  const value = standing ?? score?.value ?? 0;
  const words = scoreWords({ value, unit: score?.unit ?? "" });
  if (!start) return words;
  return `${words}, from ${scoreWords(start)} at the start${differenceWords(value, start.value)}`;
}

/** Empty from a start of 0, which nothing is a percentage of. */
function differenceWords(value: number, start: number): string {
  if (start === 0) return "";
  const percent = Math.round(((value - start) / Math.abs(start)) * 1000) / 10;
  if (percent === 0) return " (the same)";
  return ` (${Math.abs(percent)}% ${percent < 0 ? "lower" : "higher"})`;
}

/** The change's first line, without its full stop, cut at a word. */
function titleOf(change: string): string {
  const line = (change.split(/\r?\n/)[0] ?? "").trim().replace(/\.$/, "");
  if (line.length <= TITLE_CHARACTERS) return line;
  const cut = line.slice(0, TITLE_CHARACTERS - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") + 1 || cut.length).trimEnd()}…`;
}
