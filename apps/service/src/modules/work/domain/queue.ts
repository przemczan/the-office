import {
  byWayBack,
  routineStarterWords,
  type StateChangeCause,
  type Starter,
} from "./state-change.js";
import type { Task, TaskSummary } from "./task.js";
import { wayBackTakenBy, type TaskChange } from "./task-changes.js";
import type { TaskResumed, TaskStarted } from "./task-events.js";
import type { EngineUsage } from "./usage-estimate.js";
import { TaskQueued } from "./queue-events.js";
import { TaskRefused } from "./task-refused.js";
import { withStarted } from "./cap-waits.js";
import { standInsWithStarted, type UsageCapsChoice } from "./stand-ins-at-start.js";
import {
  startReasons,
  startTask,
  usageOnStandIns,
  type HeldAtStart,
  type LimitsChoice,
  type StartConditions,
} from "./task-start.js";
import { overlapsOf, overlapWords } from "./task-overlap.js";
import { DESK_STATES, STARTED_STATES, TASK_STATE_NAMES } from "./task-states.js";
import {
  heldByOtherWork,
  reasonsOf,
  shortReasonsOf,
  usageShortReasonsOf,
  type Wait,
} from "./wait.js";
import {
  blockersFirst,
  moveInOrder,
  moveToTopOfOrder,
  moveUpInOrder,
  sameOrder,
  type QueuedBlockers,
  type QueueMove,
  type QueueOrder,
  type QueueTarget,
} from "./queue-order.js";

/**
 * A Ready Task in the one Office-wide queue (spec §2.1, "A queue for Start"): only waits kept Start
 * from running it, so it waits, holding no desk, until it starts by itself. Its blockers aren't
 * kept here: each release reads them from the Task, so a dependency changed meanwhile counts.
 */
export interface QueuedTask {
  readonly taskId: string;
  /** Orders the queue, lowest first; the numbers may leave gaps. */
  readonly place: number;
  readonly queuedAt: Date;
  /** Who asked for the Start that queued it, whom the start its turn makes names. */
  readonly queuedBy: Starter;
  /** The waits that held it at its last turn, in full, as the Task page and Now show them. */
  readonly reasons: readonly string[];
  /** The short reason of each of `reasons`, in the same order, as the board card shows them. */
  readonly shortReasons: readonly string[];
  /**
   * The short reasons among `shortReasons` that are usage's (`Wait.usage`), in the same order; none
   * on a Task queued before they were kept, until the queue's next release.
   */
  readonly usageShortReasons: readonly string[];
  /**
   * Whether other work held it at its last turn (`Wait.otherWork`); false on a Task queued before
   * this was kept, until the queue's next release.
   */
  readonly heldByOtherWork: boolean;
  /** The Tasks it was queued behind for an Overlap: it waits until each is Done, Dropped or Parked. */
  readonly behind: readonly string[];
}

/** Why a Task waited in the queue from `from`, an ISO time as it is kept as JSON, until the next. */
export interface QueueStayWait {
  readonly from: string;
  readonly reasons: readonly string[];
  readonly shortReasons: readonly string[];
}

/** A Task's stay in the queue; `leftAt` undefined while it is there, or when that wasn't kept. */
export interface QueueStay {
  readonly joinedAt: Date;
  readonly leftAt: Date | undefined;
  /** In order: one more each time its short reasons changed. */
  readonly waits: readonly QueueStayWait[];
}

/**
 * The waits of a Task's stay in the queue with what holds it now, from `at` on: the same list while
 * its short reasons stay the same, as the full ones change with every figure they name.
 */
export function withQueueWait(
  waits: readonly QueueStayWait[],
  { reasons, shortReasons }: Pick<QueuedTask, "reasons" | "shortReasons">,
  at: Date,
): readonly QueueStayWait[] {
  const last = waits.at(-1);
  const same =
    last?.shortReasons.length === shortReasons.length &&
    last.shortReasons.every((reason, index) => reason === shortReasons[index]);
  return same ? waits : [...waits, { from: at.toISOString(), reasons, shortReasons }];
}

/**
 * The user's answer to an Overlap at Start: start the Task anyway, or queue it behind the Tasks it
 * overlaps. Undefined when they gave none, which refuses Start while an Overlap stands.
 */
export type OverlapChoice = "start-anyway" | "queue-behind" | undefined;

/** What Start did: started the Task, or queued it behind the others. */
export type Starting =
  | { readonly kind: "started"; readonly change: TaskChange<TaskStarted | TaskResumed> }
  | {
      readonly kind: "queued";
      readonly queued: QueuedTask;
      /** The other queued Tasks whose place its joining changed. */
      readonly replaced: readonly QueuedTask[];
      readonly event?: TaskQueued;
    };

/**
 * Start (spec §2.1): starts the Task, queues it when only waits stand in its way, or refuses with
 * every reason when any refuses. An Overlap with a Task at a desk refuses until the user chooses to
 * start anyway or to queue behind it (spec §2.1, "Overlaps at Start"); a Task already queued had
 * its Overlaps answered as it joined. It keeps its place, and the Tasks it is behind unless queued
 * behind others now. One that joins goes last, or just above the first Task waiting for it, by the
 * queued Tasks' `blockers`. `by` asked for the Start.
 * Started anyway past the usage caps or the limits, it never queues: whatever still holds it
 * refuses Start.
 */
export function startOrQueue(
  task: Task,
  conditions: StartConditions,
  held: HeldAtStart,
  queue: readonly QueuedTask[],
  {
    now,
    onOverlap,
    usageCaps = "wait",
    limits = "wait",
    blockers,
    by,
  }: {
    readonly now: Date;
    readonly onOverlap: OverlapChoice;
    readonly usageCaps?: UsageCapsChoice;
    readonly limits?: LimitsChoice;
    /** What each Task already queued waits for. */
    readonly blockers: QueuedBlockers;
    readonly by: Starter;
  },
): Starting {
  if (by.kind === "tool" && task.state !== "ready") {
    throw new TaskRefused([
      `A tool starts only a Ready Task; this one is in ${TASK_STATE_NAMES[task.state]}.`,
    ]);
  }
  const { refusals, waits } = startReasons(task, conditions, held, usageCaps, limits);
  if (refusals.length > 0) throw new TaskRefused([...refusals, ...reasonsOf(waits)]);
  const queued = queue.find(({ taskId }) => taskId === task.id);
  // A Parked Task answered its Overlaps as it started.
  const overlaps = task.state === "parked" ? [] : overlapsOf(task, held.startedTasks);
  if (overlaps.length > 0 && onOverlap === undefined && !queued) {
    throw new TaskRefused(overlaps.map(overlapWords));
  }
  const behind =
    overlaps.length > 0 && onOverlap === "queue-behind"
      ? overlaps.map(({ taskId }) => taskId)
      : (queued?.behind ?? []);
  const allWaits = [...waits, ...behindWaits(behind, held.startedTasks)];
  if (allWaits.length === 0)
    return {
      kind: "started",
      change: startTask(task, conditions, held, startedBy(task, by), usageCaps, limits),
    };
  if (usageCaps === "start-anyway" || limits === "start-anyway")
    throw new TaskRefused(reasonsOf(allWaits));
  if (queued) {
    // Started by a user, it no longer waits for the tokens of the tool that queued it.
    const queuedBy = queued.queuedBy.kind === "tool" && by.kind === "user" ? by : queued.queuedBy;
    return {
      kind: "queued",
      queued: { ...queued, ...heldBy(allWaits), queuedBy, behind },
      replaced: [],
    };
  }
  const last = {
    taskId: task.id,
    place: lastPlace(queue) + 1,
    queuedAt: now,
    queuedBy: by,
    ...heldBy(allWaits),
    behind,
  };
  const { replaced } = putBlockersFirst(
    [...queue, last],
    new Map([...blockers, [task.id, task.blockedBy]]),
  );
  return {
    kind: "queued",
    queued: replaced.find(({ taskId }) => taskId === task.id) ?? last,
    replaced: replaced.filter(({ taskId }) => taskId !== task.id),
    event: new TaskQueued(task.id, reasonsOf(allWaits)),
  };
}

/** Who a Start by hand names: the user as is, and for a Parked Task's resume, as Unparking it. */
function startedBy(task: Task, by: Starter): StateChangeCause {
  if (by.kind === "auto-mode") return { kind: "auto-mode", confirmed: [] };
  // An `office` cause, which the release before reads too.
  if (by.kind === "routine") {
    return { kind: "office", reason: `for ${routineStarterWords(by)}` };
  }
  if (task.state !== "parked" || by.kind === "tool") return by;
  const { user, person } = wayBackTakenBy(by);
  return byWayBack(user, { kind: "unpark" }, person);
}

/**
 * The cause of a queued Task's start as its turn came; for a Parked Task that waited for others,
 * the one Done last, whose end let it rejoin the queue.
 */
function startedByQueue(
  task: Task,
  blockers: readonly Task[],
  queuedBy: Starter,
): StateChangeCause {
  const last = blockers
    .filter(({ state }) => state === "done")
    .toSorted((one, other) => (other.endedAt?.getTime() ?? 0) - (one.endedAt?.getTime() ?? 0))[0];
  const rejoinedAfter = task.state === "parked" ? last?.title : undefined;
  return { kind: "queue", queuedBy, ...(rejoinedAfter !== undefined && { rejoinedAfter }) };
}

/** What a queued Task keeps of the waits that hold it. */
function heldBy(
  waits: readonly Wait[],
): Pick<QueuedTask, "reasons" | "shortReasons" | "usageShortReasons" | "heldByOtherWork"> {
  return {
    reasons: reasonsOf(waits),
    shortReasons: shortReasonsOf(waits),
    usageShortReasons: usageShortReasonsOf(waits),
    heldByOtherWork: heldByOtherWork(waits),
  };
}

/**
 * What holds a Task queued behind others: each of them still at a desk (In progress, Waiting on
 * you or Paused) among `tasks`; one Done, Dropped or Parked, or not there, no longer holds it.
 */
export function behindWaits(behind: readonly string[], tasks: readonly TaskSummary[]): Wait[] {
  return tasks
    .filter(({ id, state }) => behind.includes(id) && DESK_STATES.includes(state))
    .map(({ title }) => ({
      reason: `Queued behind "${title}" until it is Done, Dropped or Parked.`,
      short: `Behind "${title}"`,
      otherWork: true,
    }));
}

/** The queue in its order, first place first. */
export function queueOrder(queue: readonly QueuedTask[]): QueuedTask[] {
  return queue.toSorted((one, other) => one.place - other.place);
}

/** What one release did to each Task it weighed, in the queue's order. */
export interface Release {
  readonly started: readonly TaskChange<TaskStarted | TaskResumed>[];
  /** What each started Task is expected to use, by its id, on the engines it started on. */
  readonly startedEstimates: ReadonlyMap<string, readonly EngineUsage[]>;
  /** Tasks whose turn met a reason that refuses Start, with every such reason. */
  readonly refused: readonly { readonly taskId: string; readonly refusals: readonly string[] }[];
  /** Tasks still waiting, with the waits that hold them now. */
  readonly waiting: readonly QueuedTask[];
  /** The ids of those held by other reasons, of any kind, than at their last turn. */
  readonly reasonsChanged: readonly string[];
  /**
   * When each cap holding a waiting Task resets, a Stand-in Engine that could take it frees, or the
   * tool that queued it has tokens again.
   */
  readonly capResets: readonly Date[];
}

/** Why the Tasks a Shelf tool queued wait, whatever else holds them, and until when at most. */
export interface ToolStartHold {
  readonly wait: Wait;
  readonly until: Date;
}

/**
 * Starts every queued Task that can start now, in the queue's order, each counting against the
 * limits of those after it and its estimate, on the engines it starts on, against their caps
 * (`withStarted`, `standInsWithStarted`), so a Task waiting for a busy person holds none behind it.
 * A Task that meets a refusal leaves the queue; one with no conditions (queued after they were
 * read) waits on.
 * `tasks` holds the queued Tasks, every started Task and the Tasks the queued ones wait for,
 * `fireAlarmOn` the alarm, `pausedInitiativeIds` the Initiatives paused and `initiativeWaits`, by
 * Initiative id, what each waiting Initiative still waits for, all read in the hold of Starts.
 */
export function releaseQueue(
  queue: readonly QueuedTask[],
  {
    tasks,
    fireAlarmOn,
    pausedInitiativeIds,
    initiativeWaits,
    toolHolds = new Map(),
  }: {
    readonly tasks: readonly Task[];
    readonly fireAlarmOn: boolean;
    readonly pausedInitiativeIds: ReadonlySet<string>;
    readonly initiativeWaits: ReadonlyMap<string, readonly Wait[]>;
    /** What holds the Tasks each Shelf tool queued, by the tool's id. */
    readonly toolHolds?: ReadonlyMap<string, ToolStartHold>;
  },
  conditionsOf: (taskId: string) => StartConditions | undefined,
): Release {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const startedTasks = tasks.filter(({ state }) => STARTED_STATES.includes(state));
  const started: TaskChange<TaskStarted | TaskResumed>[] = [];
  const refused: { taskId: string; refusals: readonly string[] }[] = [];
  const waiting: QueuedTask[] = [];
  const reasonsChanged: string[] = [];
  const capResets: Date[] = [];
  const startedEstimates = new Map<string, readonly EngineUsage[]>();
  for (const queued of queueOrder(queue)) {
    const task = byId.get(queued.taskId);
    const read = conditionsOf(queued.taskId);
    if (!task || !read) {
      waiting.push(queued);
      continue;
    }
    const conditions = {
      ...read,
      usage: [...startedEstimates.values()].reduce(withStarted, read.usage),
      standIns: [...startedEstimates.values()].reduce(standInsWithStarted, read.standIns),
    };
    const blockers = task.blockedBy.flatMap((id) => byId.get(id) ?? []);
    const held = {
      startedTasks: [...startedTasks, ...started.map((change) => change.task)],
      blockers,
      fireAlarmOn,
      initiativePaused:
        task.initiativeId !== undefined && pausedInitiativeIds.has(task.initiativeId),
      initiativeWaits:
        task.initiativeId === undefined ? [] : (initiativeWaits.get(task.initiativeId) ?? []),
    };
    const { refusals, waits } = startReasons(task, conditions, held);
    const { queuedBy } = queued;
    const toolHold = queuedBy.kind === "tool" ? toolHolds.get(queuedBy.tool.toolId) : undefined;
    const allWaits = [
      ...waits,
      ...behindWaits(queued.behind, tasks),
      ...(toolHold ? [toolHold.wait] : []),
    ];
    if (refusals.length > 0) refused.push({ taskId: task.id, refusals });
    else if (allWaits.length > 0) {
      const stillQueued = { ...queued, ...heldBy(allWaits) };
      waiting.push(stillQueued);
      if (!sameReasons(queued, stillQueued)) reasonsChanged.push(task.id);
      capResets.push(...usageOnStandIns(conditions).resets);
      if (toolHold) capResets.push(toolHold.until);
    } else {
      started.push(
        startTask(task, conditions, held, startedByQueue(task, blockers, queued.queuedBy)),
      );
      startedEstimates.set(task.id, usageOnStandIns(conditions).usage.estimate);
    }
  }
  return { started, startedEstimates, refused, waiting, reasonsChanged, capResets };
}

/**
 * Whether both hold the same reasons, short reasons and usage's short reasons, and are held by other
 * work alike; a Task queued before any of these were kept has none.
 */
function sameReasons(one: QueuedTask, other: QueuedTask): boolean {
  return (
    sameWords(one.reasons, other.reasons) &&
    sameWords(one.shortReasons, other.shortReasons) &&
    sameWords(one.usageShortReasons, other.usageShortReasons) &&
    one.heldByOtherWork === other.heldByOtherWork
  );
}

function sameWords(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((words, at) => words === other[at]);
}

/** What a change of the queue's order did: what is saved, and what to say of it. */
export interface QueueReordering extends Omit<QueueMove, "order"> {
  /** The Tasks given another place, none when the order didn't change. */
  readonly replaced: readonly QueuedTask[];
}

/** Moves Tasks next to another queued one, their blockers and waiting Tasks with them. */
export function moveInQueue(
  queue: readonly QueuedTask[],
  blockers: QueuedBlockers,
  taskIds: readonly string[],
  target: QueueTarget,
): QueueReordering {
  return reordered(queue, moveInOrder(idsInOrder(queue), blockers, taskIds, target));
}

/** Move up: past the nearest Task ahead that isn't its own blocker (`moveUpInOrder`). */
export function moveUpInQueue(
  queue: readonly QueuedTask[],
  blockers: QueuedBlockers,
  taskId: string,
): QueueReordering {
  return reordered(queue, moveUpInOrder(idsInOrder(queue), blockers, taskId));
}

/** Move to top: first in the queue but for its own blockers (`moveToTopOfOrder`). */
export function moveToTopOfQueue(
  queue: readonly QueuedTask[],
  blockers: QueuedBlockers,
  taskId: string,
): QueueReordering {
  return reordered(queue, moveToTopOfOrder(idsInOrder(queue), blockers, taskId));
}

/** Puts every queued blocker above the Tasks waiting for it, where it isn't yet. */
export function putBlockersFirst(
  queue: readonly QueuedTask[],
  blockers: QueuedBlockers,
): QueueReordering {
  return reordered(queue, {
    order: blockersFirst(idsInOrder(queue), blockers),
    movedAlong: [],
    stayedWith: [],
  });
}

function idsInOrder(queue: readonly QueuedTask[]): QueueOrder {
  return queueOrder(queue).map(({ taskId }) => taskId);
}

/** The move with the places it changes, counted from 1; none when the order stays as it was. */
function reordered(
  queue: readonly QueuedTask[],
  { order, movedAlong, stayedWith }: QueueMove,
): QueueReordering {
  const replaced = sameOrder(idsInOrder(queue), order) ? [] : placed(queue, order);
  return { replaced, movedAlong, stayedWith };
}

/** The Tasks of the queue whose place `order` changes, each with its new one. */
function placed(queue: readonly QueuedTask[], order: QueueOrder): QueuedTask[] {
  const places = new Map(order.map((taskId, index) => [taskId, index + 1]));
  return queue.flatMap((queued) => {
    const place = places.get(queued.taskId);
    return place === undefined || place === queued.place ? [] : [{ ...queued, place }];
  });
}

function lastPlace(queue: readonly QueuedTask[]): number {
  return Math.max(0, ...queue.map(({ place }) => place));
}
