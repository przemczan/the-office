import type { Author } from "./author.js";
import type { Task } from "./task.js";
import type { TaskChange } from "./task-changes.js";
import { TaskDescriptionChanged, TaskTitleChanged } from "./task-events.js";
import { TaskRefused } from "./task-refused.js";
import { NOT_STARTED_STATES } from "./task-states.js";
import { titleProblem } from "./title.js";
import {
  NO_TEXT_EDITS,
  toolOfWriter,
  toolWrittenWords,
  type TextEdits,
  type ToolWriter,
} from "./tool-written.js";

/** What an empty Description reads, to the user and to the Agents alike. */
export const NO_DESCRIPTION = "None: the title is all there is.";

/**
 * The Description as a section of a Brief: the Planner's and every Agent Stage's (spec §2.5);
 * `writtenBy` is who brought a tool's words into it, if any, and `edits` say who changed it since.
 */
export function descriptionSection(
  description: string,
  writtenBy?: ToolWriter,
  edits: TextEdits = NO_TEXT_EDITS,
): string {
  return `## ${headingOf(writtenBy)}\n\n${descriptionWords(description, writtenBy, edits)}`;
}

function headingOf(writtenBy: ToolWriter | undefined): string {
  if (!writtenBy) return "What the user wants, in their own words";
  const { name } = toolOfWriter(writtenBy);
  return writtenBy.kind === "tool"
    ? `What the tool ${name} wrote`
    : `What was written after a question of the tool ${name}`;
}

/**
 * The Description as a planning or an asking Brief gives it, with the tool that wrote it, or whose
 * question it was written after, if one.
 */
export function descriptionValues(
  description: string,
  writtenBy: ToolWriter | undefined,
  edits: TextEdits = NO_TEXT_EDITS,
): { description: string; writtenByTool: string; writtenAfterTool: string } {
  const tool = writtenBy ? toolOfWriter(writtenBy).name : "";
  return {
    description: descriptionWords(description, writtenBy, edits),
    writtenByTool: writtenBy?.kind === "tool" ? tool : "",
    writtenAfterTool: writtenBy?.kind === "person" ? tool : "",
  };
}

/** The Description as an Agent reads it, an empty one saying so and a tool's marked as data. */
export function descriptionWords(
  description: string,
  writtenBy?: ToolWriter,
  { task, idea }: TextEdits = NO_TEXT_EDITS,
): string {
  const words = description === "" ? NO_DESCRIPTION : description;
  return writtenBy
    ? toolWrittenWords(writtenBy, "title and Description", words, [...idea, ...task])
    : words;
}

/**
 * Refuses a person working after a tool's question the title and Description of a Ready Task: they
 * were confirmed with its Plan by someone outside that Thread, and a Start there would run them
 * (spec 2.19.1, "Off limits to every tool").
 */
export function refuseRewriteAfterTool(task: Task, by: Author): void {
  if (task.state === "ready" && by.kind === "person" && by.afterTool) {
    throw new TaskRefused([
      "A Ready Task keeps its title and Description in a Thread a tool started. The user can change them.",
    ]);
  }
}

/**
 * The title, trimmed, judged as a new Task's is. It changes in any state but Done and Dropped;
 * undefined when it already reads so.
 */
export function changeTitle(task: Task, given: string): TaskChange<TaskTitleChanged> | undefined {
  if (task.state === "done" || task.state === "dropped") {
    throw new TaskRefused(["A Task keeps its title once it is Done or Dropped."]);
  }
  const problem = titleProblem(given, "Task");
  if (problem) throw new TaskRefused([problem]);
  const title = given.trim();
  if (title === task.title) return undefined;
  return { task: { ...task, title }, event: new TaskTitleChanged(task.id) };
}

/**
 * The Description, trimmed; empty leaves the title all there is (spec §2.1). It is edited
 * until the Task starts, as the Plan is; undefined when it already reads so.
 */
export function changeDescription(
  task: Task,
  given: string,
): TaskChange<TaskDescriptionChanged> | undefined {
  if (!NOT_STARTED_STATES.includes(task.state)) {
    throw new TaskRefused(["A Task keeps its Description once it has started."]);
  }
  const description = given.trim();
  if (description === task.description) return undefined;
  return { task: { ...task, description }, event: new TaskDescriptionChanged(task.id) };
}
