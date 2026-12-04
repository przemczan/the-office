import type { Author } from "./author.js";
import type { Initiative } from "./initiative.js";
import type { InitiativeChange } from "./initiative-changes.js";
import { InitiativeAutoModeSet } from "./initiative-events.js";
import { InitiativeRefused } from "./initiative-refused.js";
import type { AutoModeChange } from "./record-edits.js";
import type { Task } from "./task.js";
import type { TaskChange } from "./task-changes.js";
import { TaskAutoModeSet } from "./task-events.js";
import { TaskRefused } from "./task-refused.js";

/**
 * Auto mode (spec 2.1.5): a switch on each Initiative, the default for its Tasks, and a switch of
 * a Task's own, which wins over its Initiative's. A Task with none of its own follows its
 * Initiative; one in no Initiative is Off. `taskAutoMode` is the one place that answers.
 */

/** Where a Task's Auto mode comes from: its own switch, its Initiative's, or neither (Off). */
export type AutoModeSource = "task" | "initiative" | "none";

/** Whether a Task is in Auto mode, and where that comes from. */
export interface TaskAutoMode {
  readonly on: boolean;
  readonly from: AutoModeSource;
}

/** The Task's Auto mode: its own switch, else its Initiative's, else Off. */
export function taskAutoMode(
  task: Pick<Task, "ownAutoMode">,
  initiative: Pick<Initiative, "autoMode"> | undefined,
): TaskAutoMode {
  if (task.ownAutoMode !== null) return { on: task.ownAutoMode, from: "task" };
  if (initiative) return { on: initiative.autoMode, from: "initiative" };
  return { on: false, from: "none" };
}

/** What the Task's Auto mode is, as an Agent reads it in a record or a Brief. */
export function autoModeWords({ on, from }: TaskAutoMode): string {
  const value = on ? "on" : "off";
  if (from === "task") return `${value}, set for this Task`;
  if (from === "initiative") return `${value}, from its Initiative`;
  return `${value}, not set`;
}

function isEnded({ state }: Pick<Task | Initiative, "state">): boolean {
  return state === "done" || state === "dropped";
}

/**
 * The Task's own Auto mode switch, null to follow its Initiative, in any state but Done and
 * Dropped, kept in its History with who made it; undefined when it is already so.
 */
export function changeTaskAutoMode(
  task: Task,
  ownAutoMode: boolean | null,
  by: Author,
): TaskChange<TaskAutoModeSet> | undefined {
  if (isEnded(task)) {
    throw new TaskRefused(["A Task keeps its Auto mode once it is Done or Dropped."]);
  }
  if (task.ownAutoMode === ownAutoMode) return undefined;
  const event = new TaskAutoModeSet(task.id, ownAutoMode);
  return {
    task: { ...task, ownAutoMode },
    event,
    autoModeChanges: [autoModeChange({ kind: "task", id: task.id }, ownAutoMode, event, by)],
  };
}

/**
 * The Initiative's Auto mode switch, while it is shaping or active, kept in its History with who
 * made it; undefined when it is already so.
 */
export function changeInitiativeAutoMode(
  initiative: Initiative,
  autoMode: boolean,
  by: Author,
): InitiativeChange<InitiativeAutoModeSet> | undefined {
  if (isEnded(initiative)) {
    throw new InitiativeRefused(["An Initiative keeps its Auto mode once it is done or dropped."]);
  }
  if (initiative.autoMode === autoMode) return undefined;
  const event = new InitiativeAutoModeSet(initiative.id, autoMode);
  return {
    initiative: { ...initiative, autoMode },
    event,
    autoModeChanges: [
      autoModeChange({ kind: "initiative", id: initiative.id }, autoMode, event, by),
    ],
  };
}

function autoModeChange(
  record: AutoModeChange["record"],
  autoMode: boolean | null,
  event: InitiativeAutoModeSet | TaskAutoModeSet,
  by: Author,
): AutoModeChange {
  return { record, autoMode, at: event.occurredAt, by };
}
