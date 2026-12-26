import { routineScheduleWords } from "@the-office/contracts";
import type { RoutineEngine, RoutineProblem } from "../domain/routine-problems.js";
import type { Routine, RoutinePublishing, UsageCap } from "../domain/routine.js";

export const PUBLISHING_WORDS: Readonly<Record<RoutinePublishing, string>> = {
  "waits-for-you": "Waits for you",
  "on-its-own": "Publishes on its own",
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
}

/** A Routine on a line of its Project's list. */
export function routineLine({ routine, nextDue }: RoutineToWord): string {
  return [
    `- ${routine.title} (id ${routine.id}): ${onOffWords(routine.onSince !== undefined)}`,
    routine.confirmation ? "confirmed" : "Not confirmed",
    routineScheduleWords(routine.schedule),
    `next due: ${nextDue[0]?.toISOString() ?? "never while it is Off"}`,
  ].join("; ");
}

/** A Routine's whole record. */
export function routineRecord(read: RoutineToWord, timeZone: string): string {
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
  ].join("\n");
}

function reasonsWords(problems: readonly RoutineProblem[]): string {
  return problems.map(({ reason }) => reason).join(" ") || "nothing, it can";
}
