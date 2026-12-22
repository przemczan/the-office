import type { QueuedTask, TaskState, TaskSummary } from "@the-office/contracts";
import { lastEndedFirst } from "./last-ended-first.ts";

export interface Column {
  readonly key: string;
  readonly label: string;
  readonly hint: (planner: string) => string;
  readonly holds: (task: TaskSummary, queue: readonly QueuedTask[]) => boolean;
  /** Its cards in order; left out, they keep the service's order (priority, then manual order). */
  readonly inOrder?: (cards: readonly TaskSummary[], queue: readonly QueuedTask[]) => TaskSummary[];
}

/** The Task's place in the queue. A Task that left Ready ignores an entry not yet read as gone. */
export function queuedEntryOf(
  task: TaskSummary,
  queue: readonly QueuedTask[],
): QueuedTask | undefined {
  return task.state === "ready" ? queue.find(({ taskId }) => taskId === task.id) : undefined;
}

/** A Parked Task's queued resume: it stays on its card in In progress, never in Queued. */
export function queuedResumeOf(
  task: TaskSummary,
  queue: readonly QueuedTask[],
): QueuedTask | undefined {
  return task.state === "parked"
    ? queue.find(({ taskId }) => taskId === task.id)
    : queuedEntryOf(task, queue);
}

function inStates(...states: readonly TaskState[]): Column["holds"] {
  return (task) => states.includes(task.state);
}

function placeOf(task: TaskSummary, queue: readonly QueuedTask[]): number {
  return queuedEntryOf(task, queue)?.place ?? 0;
}

/**
 * A queued Task stays Ready (spec §2.1, "A queue for Start"): Queued only shows it apart, so Ready
 * holds what waits for the user. Waiting on you, Paused and Parked are In progress's side states; Dropped
 * ends a Task like Done.
 */
export const COLUMNS: readonly Column[] = [
  { key: "backlog", label: "Backlog", holds: inStates("backlog"), hint: () => "Not planned yet" },
  {
    key: "planning",
    label: "Planning",
    holds: inStates("planning"),
    hint: (planner) => `Plan and Definition of Done with ${planner}`,
  },
  {
    key: "ready",
    label: "Ready",
    holds: (task, queue) => task.state === "ready" && !queuedEntryOf(task, queue),
    hint: () => "Starting is your call",
  },
  {
    key: "queued",
    label: "Queued",
    holds: (task, queue) => queuedEntryOf(task, queue) !== undefined,
    inOrder: (cards, queue) =>
      cards.toSorted((first, second) => placeOf(first, queue) - placeOf(second, queue)),
    hint: () => "They start by themselves when their turn comes",
  },
  {
    key: "in-progress",
    label: "In progress",
    holds: inStates("in-progress", "waiting-on-you", "paused", "parked"),
    hint: () => "Agents work its Pipeline",
  },
  {
    key: "done",
    label: "Done",
    holds: inStates("done", "dropped"),
    inOrder: (cards) => cards.toSorted(lastEndedFirst),
    hint: () => "Done and dropped",
  },
];

/** Whether the column is Queued, which shows the queue for Start in its own order. */
export function isQueued({ key }: Column): boolean {
  return key === "queued";
}

/** The column's cards among `tasks`, in the order they show. */
export function cardsIn(
  column: Column,
  tasks: readonly TaskSummary[],
  queue: readonly QueuedTask[],
): TaskSummary[] {
  const cards = tasks.filter((task) => column.holds(task, queue));
  return column.inOrder?.(cards, queue) ?? cards;
}

/** The index of the column a sideways scroll shows: the one whose snap point is nearest. */
export function columnAt(scrollLeft: number, width: number, count: number): number {
  if (width <= 0 || count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(scrollLeft / width)));
}
