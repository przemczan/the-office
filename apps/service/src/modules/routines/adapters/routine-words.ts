import { routineScheduleWords } from "@the-office/contracts";
import type { RoutineEngine, RoutineProblem } from "../domain/routine-problems.js";
import type { FindingHow, FindingTask, RunFinding } from "../domain/routine-finding.js";
import { quietResultOf, type RoutineRunRead } from "../domain/routine-run.js";
import type { Routine, RoutinePublishing, UsageCap } from "../domain/routine.js";

export const PUBLISHING_WORDS: Readonly<Record<RoutinePublishing, string>> = {
  "waits-for-you": "Waits for you",
  "on-its-own": "Publishes on its own",
};

export const FINDING_HOW_WORDS: Readonly<Record<FindingHow, string>> = {
  new: "New",
  "found-again": "Found again",
  "came-back": "Came back",
  "dropped-before": "Dropped before",
};

export const FINDING_STATE_WORDS: Readonly<Record<FindingTask["state"], string>> = {
  open: "open",
  done: "Done",
  dropped: "Dropped",
};

export function onOffWords(on: boolean): string {
  return on ? "On" : "Off";
}

export function usageCapWords({ fiveHour, sevenDay, dailyCap }: UsageCap): string {
  return `${fiveHour}% of the 5-hour window, ${sevenDay}% of the 7-day window, ${dailyCap}% of a Daily cap`;
}

/** A Routine with what its page reads live, as an Agent's record of it words them. */
export interface RoutineToWord {
  readonly routine: Routine;
  readonly pipelineName: string | undefined;
  readonly engines: readonly RoutineEngine[];
  readonly nextDue: readonly Date[];
  readonly switchOnProblems: readonly RoutineProblem[];
  readonly cannotRun: readonly RoutineProblem[];
  readonly runs: { readonly last: RoutineRunRead | undefined };
}

/** A run by hand as the Agent who asked for it reads it. */
export function runStartWords(read: RoutineRunRead): string {
  const { run, task } = read;
  if (run.start.kind === "could-not-start") {
    return `Run ${run.number} couldn't start: ${run.start.reasons.join(" ")}`;
  }
  return `Run ${run.number}: ${resultWords(read)}${task ? `, its Task "${task.title}" (id ${task.taskId})` : ""}.`;
}

/** One run on a line of a Routine's record. */
function runLine(read: RoutineRunRead): string {
  const { run, task } = read;
  const { number, dueAt, dueTimes, ranBy } = run;
  const asked = ranBy
    ? ` by ${ranBy.kind === "user" ? ranBy.user.name : ranBy.name}`
    : dueTimes > 1
      ? `, catch-up for ${dueTimes}`
      : "";
  return [
    `- Run ${number}, ${dueAt.toISOString()}${asked}: ${resultWords(read)}`,
    ...(task ? [`"${task.title}" (Task id ${task.taskId})`] : []),
    ...read.findings.map(findingWords),
  ].join("; ");
}

function findingWords({ how, task }: RunFinding): string {
  return `finding, ${FINDING_HOW_WORDS[how]}: "${task.title}" (Task id ${task.id})`;
}

export function resultWords(read: RoutineRunRead): string {
  const {
    run: { start },
    task,
  } = read;
  const quiet = quietResultOf(read);
  if (quiet) return quiet === "findings" ? "Findings" : "Nothing found";
  if (start.kind === "skipped") return "Skipped, as the last Task was still open";
  if (start.kind === "could-not-start") return `Couldn't start: ${start.reasons.join(" ")}`;
  if (!task) return start.kind === "opening" ? "starting" : "Dropped";
  const { status } = task;
  switch (status.state) {
    case "queued":
      return `Queued${status.reasons.length > 0 ? ` (${status.reasons.join("; ")})` : ""}`;
    case "parked":
      return `Parked${status.reasons.length > 0 ? ` (${status.reasons.join("; ")})` : ""}`;
    case "published":
      return `Published, ${status.published.pullRequestUrl ?? `commit ${status.published.commit}`}`;
    case "ready":
      return "Ready";
    case "running":
      return "Running";
    case "waiting-on-you":
      return "Waiting on the user";
    case "failed":
      return "Failed";
    case "paused":
      return "Paused";
    case "done":
      return "Done";
    case "dropped":
      return "Dropped";
  }
}

/** A Routine on a line of its Project's list. */
export function routineLine({ routine, nextDue, runs }: RoutineToWord): string {
  return [
    `- ${routine.title} (id ${routine.id}): ${onOffWords(routine.onSince !== undefined)}`,
    routine.confirmation ? "confirmed" : "Not confirmed",
    routineScheduleWords(routine.schedule),
    `next due: ${nextDue[0]?.toISOString() ?? "never while it is Off"}`,
    `last run: ${runs.last ? resultWords(runs.last) : "none yet"}`,
  ].join("; ");
}

/** A Routine's whole record. */
export function routineRecord(
  read: RoutineToWord,
  runs: readonly RoutineRunRead[],
  timeZone: string,
): string {
  const { routine, pipelineName, engines, nextDue, switchOnProblems, cannotRun } = read;
  const { confirmation, definitionOfDone, filesToChange } = routine;
  return [
    `${routine.title} (id ${routine.id}), a Routine of the Project ${routine.projectId}`,
    `- State: ${onOffWords(routine.onSince !== undefined)}`,
    `- Confirmed: ${confirmation ? `by ${confirmation.by.name}, ${confirmation.at.toISOString()}` : "Not confirmed; the user confirms it on its page"}`,
    `- Can't be switched on because: ${reasonsWords(switchOnProblems)}`,
    `- Can't run because: ${reasonsWords(cannotRun)}`,
    `- Schedule: ${routineScheduleWords(routine.schedule)}, on the office's clock (${timeZone})`,
    `- Next due: ${nextDue.map((due) => due.toISOString()).join(", ") || "never while it is Off"}`,
    `- Kind: ${routine.kind}`,
    `- Priority: ${routine.priority}`,
    `- Pipeline: ${pipelineName ?? "gone"} (id ${routine.pipelineId})`,
    `- Engines its Stages run on: ${engines.map(({ name }) => name).join(", ") || "none"}`,
    `- Usage cap: ${usageCapWords(routine.usageCap)}`,
    `- Publishing: ${PUBLISHING_WORDS[routine.publishing]}`,
    `- Auto mode: ${onOffWords(routine.autoMode).toLowerCase()}`,
    `- Files to change: ${filesToChange.join(", ") || "none"}`,
    "",
    `Description:\n${routine.description || "none"}`,
    "",
    `Plan:\n${routine.plan || "none"}`,
    "",
    `Definition of Done:\n${definitionOfDone.map((statement, index) => `${index + 1}. ${statement}`).join("\n") || "none"}`,
    "",
    `Runs, newest first:\n${runs.map(runLine).join("\n") || "none"}`,
  ].join("\n");
}

function reasonsWords(problems: readonly RoutineProblem[]): string {
  return problems.map(({ reason }) => reason).join(" ") || "nothing, it can";
}
