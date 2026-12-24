import type { Task } from "@the-office/contracts";
import {
  NOT_STARTED,
  reportedMetCount,
  YOURS_TO_CHECK,
  type DefinitionOfDoneReports,
} from "../../shell/work/work-words.ts";
import { isPublishingTask } from "./initiative-words.ts";
import { firstLine, withoutMarkdownMarks } from "./stage-words.ts";

/** The Definition of Done as the user writes it, one statement per line; blank lines say nothing. */
export function statementsOf(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/**
 * What a changing Save does to a Ready Task, said before it happens: back to Planning, or to
 * Backlog for one never planned (marked Ready from Backlog), as the service moves it.
 */
export function leavesReadyWords(
  { hasPlanningThread }: Pick<Task, "hasPlanningThread">,
  queued: boolean,
): string {
  const move = queued ? "takes this Task out of the queue and moves it" : "moves this Task";
  const to = hasPlanningThread ? "Planning" : "Backlog";
  return `Saving a change ${move} back to ${to}, to confirm and mark Ready again.`;
}

/** The Definition of Done's folded line: where it stands before Start, Reported met from then on. */
export function definitionOfDoneSummary(
  task: Pick<Task, "state" | "madeFor" | "definitionOfDone" | "definitionOfDoneConfirmed">,
  reports: DefinitionOfDoneReports,
): string {
  const statements = task.definitionOfDone;
  if (statements.length === 0) return isPublishingTask(task) ? "None" : "Not written yet";
  if (!NOT_STARTED.includes(task.state)) {
    const { met, total } = reportedMetCount(statements, reports);
    if (total === 0) return YOURS_TO_CHECK;
    const yours = statements.length - total;
    return `${met} of ${total} Reported met${yours > 0 ? ` · ${yours} yours to check` : ""}`;
  }
  const count = `${statements.length} ${statements.length === 1 ? "statement" : "statements"}`;
  return task.definitionOfDoneConfirmed ? count : `${count} · not confirmed yet`;
}

/** What a Task's empty Definition of Done reads; a Publishing Task's is The Office's, not planned. */
export function noDefinitionOfDoneWords(
  task: Pick<Task, "state" | "madeFor">,
  planner: string,
): string {
  if (isPublishingTask(task)) return "None: the Initiative's Done Tasks in this Project have none.";
  return task.state === "shaping"
    ? `Not written yet. ${WRITTEN_ONCE_CONFIRMED}`
    : `Not written yet. ${planner} proposes it while planning, or write it yourself; a Task can't be Ready without one.`;
}

/** What a part not written yet waits for in Shaping. */
export const WRITTEN_ONCE_CONFIRMED = "It is written once the Initiative is confirmed.";

/** What an empty Description reads, as the service words it in the Agents' Briefs. */
export const NO_DESCRIPTION = "None: the title is all there is.";

/** The Description's folded line: its first line without its Markdown marks. */
export function descriptionSummary({ description }: Pick<Task, "description">): string {
  return description === "" ? "None" : withoutMarkdownMarks(firstLine(description));
}

/** The Plan's folded line: its first line without its Markdown marks, and the files it expects. */
export function planSummary({ plan, filesToChange }: Pick<Task, "plan" | "filesToChange">): string {
  if (plan === "") return "No Plan yet";
  const opening = withoutMarkdownMarks(firstLine(plan));
  if (filesToChange.length === 0) return opening;
  return `${opening} · ${filesToChange.length} ${filesToChange.length === 1 ? "file" : "files"}`;
}
