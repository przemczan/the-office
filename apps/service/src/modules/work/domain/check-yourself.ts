import type { UserRef } from "./author.js";
import { newBugTask } from "./bug-task.js";
import type { NewTask, Task } from "./task.js";
import { TITLE_LENGTH } from "./title.js";

/** Why a statement is left to the user: theirs from the start, Out of reach, or let through unmet. */
export type CheckYourselfReason = "yours" | "out-of-reach" | "not-reported-met";

/**
 * A Definition of Done statement a Task ended with that the user is left to check, as Pipelines
 * decided it; its words are kept, so the list stands by itself.
 */
export interface LeftToCheck {
  readonly number: number;
  readonly statement: string;
  readonly reason: CheckYourselfReason;
  /** Why an Agent couldn't check it, when one said. */
  readonly why: string | undefined;
}

/** A statement of a Done Task's Check yourself list (spec §2.1.3), as the user left it. */
export interface CheckYourselfStatement extends LeftToCheck {
  /** Who ticked it and when; undefined while unticked. */
  readonly ticked: { readonly by: UserRef | undefined; readonly at: Date } | undefined;
  /** The Bug Task opened from it; undefined for none. */
  readonly bugTask: { readonly id: string; readonly title: string } | undefined;
}

/** Which statement of which Task's Check yourself list a Bug Task is opened from. */
export interface CheckYourselfPlace {
  readonly taskId: string;
  readonly number: number;
}

export function notOnTheListWords(number: number): string {
  return `Statement ${number} isn't on the Task's Check yourself list.`;
}

export function bugTaskAlreadyOpenedWords({ id, title }: Pick<Task, "id" | "title">): string {
  return `A Bug Task was already opened from this statement: "${title}" (Task ${id}).`;
}

const BUG_TITLE_START = "Not met: ";

/** The Bug Task opened from a statement of `source`'s Check yourself list that turned out wrong. */
export function bugTaskFromStatement(
  source: Pick<Task, "title" | "projectId">,
  { statement, why }: Pick<CheckYourselfStatement, "statement" | "why">,
): NewTask {
  return newBugTask({
    title: bugTitleOf(statement),
    description: [
      `This statement of the Definition of Done of "${source.title}" isn't met:`,
      quoted(statement),
      ...(why === undefined ? [] : ["Why it was left to the user to check:", quoted(why)]),
    ].join("\n\n"),
    projectId: source.projectId,
  });
}

/** The statement on one line, cut to what a Task's title holds. */
function bugTitleOf(statement: string): string {
  const title = `${BUG_TITLE_START}${statement.trim().replaceAll(/\s+/g, " ")}`;
  return title.length <= TITLE_LENGTH ? title : `${title.slice(0, TITLE_LENGTH - 1)}…`;
}

function quoted(text: string): string {
  return text
    .trim()
    .split("\n")
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
}

const REASON_WORDS: Readonly<Record<CheckYourselfReason, string>> = {
  yours: "the user's own to check",
  "out-of-reach": "Out of reach of the Agents",
  "not-reported-met": "not reported met",
};

/** A Task's list on its record, with how far the user got. */
export function checkYourselfLines(statements: readonly CheckYourselfStatement[]): string[] {
  const checked = statements.filter(({ ticked }) => ticked).length;
  return [
    `Check yourself, ${checked} of ${statements.length} checked:`,
    ...statements.flatMap(({ number, statement, reason, why, ticked, bugTask }) => [
      `- Statement ${number}: ${statement}`,
      `  Left to the user: ${REASON_WORDS[reason]}${why === undefined ? "" : `: ${why}`}`,
      ticked
        ? `  Checked by ${ticked.by ? `the user ${ticked.by.name}` : "the user"} on ${ticked.at.toISOString()}`
        : "  Not checked yet",
      ...(bugTask ? [`  Bug Task opened from it: ${bugTask.title} (Task ${bugTask.id})`] : []),
    ]),
  ];
}
