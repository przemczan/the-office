import type { MoveInQueueInput, QueuedTask, TaskSummary } from "@the-office/contracts";

/** Where cards moved in the Queued column land: next to a queued Task the column shows. */
export type QueueTarget = { readonly before: string } | { readonly after: string };

/** What the pointer is at in the column: the card under it, else the first card below it. */
export interface QueuePointer {
  readonly over: string | undefined;
  readonly below: string | undefined;
}

/**
 * Where a drop at `pointer` puts the `moving` cards, neighbours among `cards`, the column's in their
 * order: after the card they are dragged down onto, before one they are dragged up onto, and between
 * two cards or blocks, before the card below. Undefined where they would stay as they are.
 */
export function queueTargetAt(
  cards: readonly TaskSummary[],
  moving: readonly TaskSummary[],
  { over, below }: QueuePointer,
): QueueTarget | undefined {
  const isMoving = (id: string): boolean => moving.some((card) => card.id === id);
  const from = cards.findIndex(({ id }) => isMoving(id));
  const others = cards.filter(({ id }) => !isMoving(id));
  const onto = over ?? below;
  if (onto === undefined) {
    const last = others.at(-1);
    return last && from < others.length ? { after: last.id } : undefined;
  }
  const at = others.findIndex(({ id }) => id === onto);
  if (at < 0) return undefined;
  const after = over !== undefined && at >= from;
  const landing = after ? at + 1 : at;
  if (landing === from) return undefined;
  return after ? { after: onto } : { before: onto };
}

/**
 * Where a step up or down puts `task`: past the nearest shown card that needn't move with it, its
 * own blocker on the way up or a Task waiting for it on the way down. Undefined when there is none.
 */
export function queueTargetByStep(
  cards: readonly TaskSummary[],
  task: TaskSummary,
  step: "up" | "down",
  tied: { readonly tasks: readonly TaskSummary[]; readonly queue: readonly QueuedTask[] },
): QueueTarget | undefined {
  const at = cards.findIndex(({ id }) => id === task.id);
  if (at < 0) return undefined;
  const isQueued = new Set(tied.queue.map(({ taskId }) => taskId));
  const queued = tied.tasks.filter(({ id }) => isQueued.has(id));
  if (step === "up") {
    const passed = cards.slice(0, at).findLast(({ id }) => !waitsFor(task.id, id, queued));
    return passed && { before: passed.id };
  }
  const passed = cards.slice(at + 1).find(({ id }) => !waitsFor(id, task.id, queued));
  return passed && { after: passed.id };
}

/** Whether the queued Task waits for the other one, through a chain of queued Tasks too. */
function waitsFor(taskId: string, blockerId: string, queued: readonly TaskSummary[]): boolean {
  const seen = new Set<string>();
  const pending = [taskId];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    const waiting = next;
    const blockers = queued.find(({ id }) => id === waiting)?.blockedBy ?? [];
    if (blockers.includes(blockerId)) return true;
    pending.push(...blockers);
  }
  return false;
}

/** The queue as the move leaves it, but for the Tasks that move along, which the service answers. */
export function queueAfterMove(
  queue: readonly QueuedTask[],
  { taskIds, before, after }: MoveInQueueInput,
): QueuedTask[] {
  const isMoving = ({ taskId }: QueuedTask): boolean => taskIds.includes(taskId);
  const inOrder = queue.toSorted((first, second) => first.place - second.place);
  const others = inOrder.filter((entry) => !isMoving(entry));
  const target = others.findIndex(({ taskId }) => taskId === (before ?? after));
  if (target < 0) return [...queue];
  const at = before === undefined ? target + 1 : target;
  return [...others.slice(0, at), ...inOrder.filter(isMoving), ...others.slice(at)].map(
    (entry, index) => ({ ...entry, place: index + 1 }),
  );
}
