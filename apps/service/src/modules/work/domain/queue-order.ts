import { TaskRefused } from "./task-refused.js";

/*
 * The queue's one ordering rule (spec §2.1.5, "Blockers first in the queue"): a Task never sits
 * above a Task it waits for that is queued too, so the two move together. Pure over the queue's
 * Task ids, first place first. An Overlap (`QueuedTask.behind`) is no blocker here.
 */

/** The queued Tasks' ids, first place first. */
export type QueueOrder = readonly string[];

/** By queued Task's id, the ids of every Task it waits for, queued or not. */
export type QueuedBlockers = ReadonlyMap<string, readonly string[]>;

/** Where moved Tasks land: just before or just after another queued Task. */
export type QueueTarget = { readonly before: string } | { readonly after: string };

/** How a Task is tied to the ones moved: they wait for it, or it waits for one of them. */
export type QueueTie = "blocker" | "waiting";

/** A Task the order ties to the ones moved, through chains too. */
export interface TiedInQueue {
  readonly taskId: string;
  readonly as: QueueTie;
}

/** What a move did to the queue. */
export interface QueueMove {
  readonly order: QueueOrder;
  /** The Tasks not asked for that moved with those asked for. */
  readonly movedAlong: readonly TiedInQueue[];
  /** The Tasks not asked for that kept their place, which stopped the move short of its target. */
  readonly stayedWith: readonly TiedInQueue[];
}

const NOT_QUEUED = "The Task isn't in the queue.";
const ALREADY_FIRST = "The Task is already first in the queue.";
const ONLY_BLOCKERS_AHEAD = "Only its blockers are ahead of it in the queue.";

/**
 * The order with each Task's queued blockers, and theirs, just above it when they weren't above it
 * already; everything else keeps its order. A cycle, which dependencies refuse, ends the walk.
 */
export function blockersFirst(order: QueueOrder, blockers: QueuedBlockers): QueueOrder {
  const visited = new Set<string>();
  const sorted: string[] = [];
  const visit = (taskId: string): void => {
    if (visited.has(taskId)) return;
    visited.add(taskId);
    const its = new Set(blockers.get(taskId));
    for (const blocker of order.filter((id) => its.has(id))) visit(blocker);
    sorted.push(taskId);
  };
  for (const taskId of order) visit(taskId);
  return sorted;
}

/**
 * Moves the Tasks to the target, bringing along every queued blocker the move would leave below
 * them and every queued waiting Task it would leave above them. They land together, in the order
 * they had, which was valid already. Refuses a Task or a target that isn't queued, and a target
 * that is one of the Tasks moved.
 */
export function moveInOrder(
  held: QueueOrder,
  blockers: QueuedBlockers,
  taskIds: readonly string[],
  target: QueueTarget,
): QueueMove {
  const order = blockersFirst(held, blockers);
  const targetId = "before" in target ? target.before : target.after;
  if (taskIds.some((taskId) => !order.includes(taskId))) throw new TaskRefused([NOT_QUEUED]);
  if (!order.includes(targetId)) {
    throw new TaskRefused(["The Task to move next to isn't in the queue."]);
  }
  if (taskIds.includes(targetId)) throw new TaskRefused(["A Task can't move next to itself."]);

  const gap = order.indexOf(targetId) + ("before" in target ? 0 : 1);
  const tied = tiesAcross(order, gap, blockers, taskIds);
  const moving = new Set([...taskIds, ...tied.keys()]);
  const staying = (part: QueueOrder): QueueOrder => part.filter((id) => !moving.has(id));
  const moved = [
    ...staying(order.slice(0, gap)),
    ...order.filter((id) => moving.has(id)),
    ...staying(order.slice(gap)),
  ];

  const ties = order.flatMap((taskId) => {
    const as = tied.get(taskId);
    return as ? [{ taskId, as }] : [];
  });
  const passed = ties.filter(({ taskId }) => passedAny(taskId, order, moved, staying(order)));
  return {
    order: moved,
    movedAlong: passed,
    stayedWith: ties.filter((tie) => !passed.includes(tie)),
  };
}

/**
 * Move up: past the nearest Task ahead that isn't one of its own blockers, which come along.
 * Refuses when it isn't queued, is already first or has only its blockers ahead.
 */
export function moveUpInOrder(
  held: QueueOrder,
  blockers: QueuedBlockers,
  taskId: string,
): QueueMove {
  return moveInOrder(held, blockers, [taskId], {
    before: passableAhead(held, blockers, taskId).at(-1)!,
  });
}

/** Move to top: before the first Task ahead that isn't one of its blockers. Refuses as Move up. */
export function moveToTopOfOrder(
  held: QueueOrder,
  blockers: QueuedBlockers,
  taskId: string,
): QueueMove {
  return moveInOrder(held, blockers, [taskId], {
    before: passableAhead(held, blockers, taskId)[0]!,
  });
}

/** The Tasks ahead of this one that aren't its blockers, through chains; at least one, or refused. */
function passableAhead(held: QueueOrder, blockers: QueuedBlockers, taskId: string): QueueOrder {
  const order = blockersFirst(held, blockers);
  const at = order.indexOf(taskId);
  if (at === -1) throw new TaskRefused([NOT_QUEUED]);
  if (at === 0) throw new TaskRefused([ALREADY_FIRST]);
  const own = blockersThroughChains(taskId, blockers);
  const passable = order.slice(0, at).filter((id) => !own.has(id));
  if (passable.length === 0) throw new TaskRefused([ONLY_BLOCKERS_AHEAD]);
  return passable;
}

function blockersThroughChains(taskId: string, blockers: QueuedBlockers): ReadonlySet<string> {
  const found = new Set<string>();
  const pending = [taskId];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    for (const blocker of blockers.get(next) ?? []) {
      if (found.has(blocker)) continue;
      found.add(blocker);
      pending.push(blocker);
    }
  }
  return found;
}

/**
 * The Tasks that must cross the gap with those moved: a blocker below it, or a waiting Task above
 * it, of a Task moved or of one brought along.
 */
function tiesAcross(
  order: QueueOrder,
  gap: number,
  blockers: QueuedBlockers,
  taskIds: readonly string[],
): ReadonlyMap<string, QueueTie> {
  const above = order.slice(0, gap);
  const below = order.slice(gap);
  const moving = new Set(taskIds);
  const tied = new Map<string, QueueTie>();
  const pending = [...taskIds];
  const bring = (taskId: string, as: QueueTie): void => {
    if (moving.has(taskId)) return;
    moving.add(taskId);
    tied.set(taskId, as);
    pending.push(taskId);
  };
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const moved = next;
    for (const id of below) if (blockers.get(moved)?.includes(id)) bring(id, "blocker");
    for (const id of above) if (blockers.get(id)?.includes(moved)) bring(id, "waiting");
  }
  return tied;
}

/** Whether the Task is on the other side of one of the Tasks that stayed than it was. */
function passedAny(
  taskId: string,
  before: QueueOrder,
  after: QueueOrder,
  stayed: QueueOrder,
): boolean {
  const aheadIn = (order: QueueOrder): number => {
    const ahead = new Set(order.slice(0, order.indexOf(taskId)));
    return stayed.filter((id) => ahead.has(id)).length;
  };
  return aheadIn(before) !== aheadIn(after);
}

/** Whether both hold the same Tasks in the same order. */
export function sameOrder(one: QueueOrder, other: QueueOrder): boolean {
  return one.length === other.length && one.every((taskId, at) => taskId === other[at]);
}
