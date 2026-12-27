import type { DomainEvent } from "../../../platform/events/domain-event.js";
import type { ToolCreator } from "./author.js";
import { dropIdea, editIdea, type IdeaChange } from "./idea-changes.js";
import type { IdeaDropped, IdeaEdited } from "./idea-events.js";
import { IdeaRefused } from "./idea-refused.js";
import type { Idea } from "./idea.js";
import { withIdeaEdits, withTaskEdits } from "./record-edits.js";
import { changePriority, dropTask, type TaskChange } from "./task-changes.js";
import { changeDescription, changeTitle } from "./task-description.js";
import type { TaskStateChanged } from "./task-events.js";
import { TaskRefused } from "./task-refused.js";
import { changeTags } from "./task-tags.js";
import type { Priority, Task } from "./task.js";

/*
 * What a Shelf tool changes of a Task or an Idea (spec 2.19.1, "Changing work"): less than a user
 * may, so it never rewrites what the user confirmed, nor over words it didn't read.
 */

/** A field as the tool read it, and as it would be. */
export interface FieldChange<Value> {
  readonly from: Value;
  readonly to: Value;
}

export interface ToolTaskChange {
  readonly title?: FieldChange<string> | undefined;
  readonly description?: FieldChange<string> | undefined;
  readonly priority?: FieldChange<Priority> | undefined;
  readonly tags?: FieldChange<readonly string[]> | undefined;
}

export interface ToolIdeaChange {
  readonly title?: FieldChange<string> | undefined;
  readonly notes?: FieldChange<string> | undefined;
}

/** Someone changed a field after the tool read it. */
export class ChangedSince extends Error {
  constructor(fields: readonly string[]) {
    super(`Changed since the tool read it: ${fields.join(", ")}.`);
  }
}

/** The Task with every field of `change` changed; undefined when it already reads so. */
export function changeTaskByTool(
  task: Task,
  change: ToolTaskChange,
  tool: ToolCreator,
): (TaskChange<DomainEvent> & { readonly events: readonly DomainEvent[] }) | undefined {
  const { title, description, priority, tags } = change;
  if ((title || description) && task.state !== "backlog") {
    throw new TaskRefused([
      "A tool changes a Task's title and Description only while it is in Backlog.",
    ]);
  }
  if (task.state === "done" || task.state === "dropped") {
    throw new TaskRefused([
      "A tool changes a Task's priority and Tags only until it is Done or Dropped.",
    ]);
  }
  refuseChangedSince([
    ["title", title, task.title],
    ["Description", description, task.description],
    ["priority", priority, task.priority],
    ["Tags", tags, task.tags],
  ]);
  const steps: ((held: Task) => TaskChange<DomainEvent> | undefined)[] = [
    ...(title ? [(held: Task) => changeTitle(held, title.to)] : []),
    ...(description ? [(held: Task) => changeDescription(held, description.to)] : []),
    ...(priority ? [(held: Task) => changePriority(held, priority.to)] : []),
    ...(tags ? [(held: Task) => changeTags(held, tags.to)] : []),
  ];
  let changed = task;
  const events: DomainEvent[] = [];
  for (const step of steps) {
    const made = step(changed);
    if (!made) continue;
    changed = made.task;
    events.push(made.event);
  }
  const [event] = events;
  return event && withTaskEdits({ task: changed, event, events }, task, tool);
}

export function dropTaskByTool(
  task: Task,
  tool: ToolCreator,
): TaskChange<TaskStateChanged> | undefined {
  if (task.state !== "backlog") {
    throw new TaskRefused(["A tool drops a Task only while it is in Backlog."]);
  }
  return dropTask(task, tool);
}

/** The Idea with every field of `change` changed; undefined when it already reads so. */
export function changeIdeaByTool(
  idea: Idea,
  change: ToolIdeaChange,
  tool: ToolCreator,
  at: Date,
): IdeaChange<IdeaEdited> | undefined {
  refuseUnlessNew(idea, "changes");
  const { title, notes } = change;
  refuseChangedSince([
    ["title", title, idea.title],
    ["notes", notes, idea.notes],
  ]);
  const edit = {
    title: title?.to ?? idea.title,
    notes: notes?.to ?? idea.notes,
    projectId: idea.projectId,
  };
  return withIdeaEdits(editIdea(idea, edit, at), idea, tool);
}

export function dropIdeaByTool(
  idea: Idea,
  tool: ToolCreator,
  at: Date,
): IdeaChange<IdeaDropped> | undefined {
  refuseUnlessNew(idea, "drops");
  return withIdeaEdits(dropIdea(idea, at), idea, tool);
}

function refuseUnlessNew(idea: Idea, verb: "changes" | "drops"): void {
  if (idea.state === "new") return;
  throw new IdeaRefused([`A tool ${verb} an Idea only until it is shaped or Dropped.`]);
}

type ReadField = readonly [
  name: string,
  change: FieldChange<string | readonly string[]> | undefined,
  now: string | readonly string[],
];

function refuseChangedSince(fields: readonly ReadField[]): void {
  const changed = fields.filter(
    ([, change, now]) => change && JSON.stringify(change.from) !== JSON.stringify(now),
  );
  if (changed.length > 0) throw new ChangedSince(changed.map(([name]) => name));
}
