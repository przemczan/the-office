import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { forgettingReads } from "../../../../platform/database/read-scope.js";
import { retriedTransaction } from "../../../../platform/database/retried-transaction.js";
import {
  withQueueWait,
  type QueuedTask,
  type QueueReordering,
  type QueueStay,
  type Release,
  type Starting,
} from "../../domain/queue.js";
import type { QueuedBlockers } from "../../domain/queue-order.js";
import { resumeJoinedQueue } from "../../domain/routine-task.js";
import type { Task } from "../../domain/task.js";
import type { TaskChange } from "../../domain/task-changes.js";
import { TaskStarted, type TaskResumed } from "../../domain/task-events.js";
import type { HeldAtStart } from "../../domain/task-start.js";
import { STARTED_STATES } from "../../domain/task-states.js";
import {
  QueueRepository,
  type EstimatesAtStart,
  type HeldForRelease,
} from "../../ports/queue-repository.js";
import { initiativeWaitHolds } from "../../domain/waits-for.js";
import type { Wait } from "../../domain/wait.js";
import { heldFireAlarm } from "./postgres-fire-alarm-repository.js";
import { holdingWaitsOf } from "./wait-rows.js";
import { queue, queueStays } from "./queue.schema.js";
import { initiatives, tasks } from "./work.schema.js";
import {
  starterOf,
  toStarterRow,
  heldTask,
  inTaskStates,
  holdStarts,
  keepStateChange,
  toTask,
  taskRowUpdate,
  type Transaction,
} from "./work-rows.js";

type QueueRow = typeof queue.$inferSelect;

/**
 * The fire alarm is read in the hold of Starts, on its transaction: sounding it holds Starts once it
 * is on, so a Start either sees it or started before the alarm paused every started Task. Each
 * transaction runs again after a deadlock (`retriedTransaction`), its rows held in id order.
 */
@Injectable()
export class PostgresQueueRepository extends QueueRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async list(): Promise<readonly QueuedTask[]> {
    return (await this.database.select().from(queue)).map(toQueuedTask);
  }

  async staysOf(taskId: string): Promise<readonly QueueStay[]> {
    const rows = await this.database
      .select()
      .from(queueStays)
      .where(eq(queueStays.taskId, taskId))
      .orderBy(asc(queueStays.joinedAt), asc(queueStays.id));
    return rows.map(({ joinedAt, leftAt, waits }) => ({
      joinedAt,
      leftAt: leftAt ?? undefined,
      waits,
    }));
  }

  async start(
    id: string,
    decide: (
      task: Task,
      held: HeldAtStart,
      queue: readonly QueuedTask[],
      blockers: QueuedBlockers,
    ) => Starting,
    estimatesAtStart: EstimatesAtStart,
  ): Promise<Starting> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        await holdStarts(transaction);
        const task = await heldTask(transaction, id);
        const held = {
          startedTasks: await startedTasks(transaction),
          blockers: await tasksById(transaction, task.blockedBy),
          fireAlarmOn: await this.fireAlarmOn(transaction),
          initiativePaused: await isInitiativePaused(transaction, task.initiativeId),
          initiativeWaits: await waitsOfInitiative(transaction, task.initiativeId),
        };
        const starting = decide(
          task,
          held,
          await heldQueue(transaction),
          await queuedBlockers(transaction),
        );
        if (starting.kind === "started") {
          await saveStarted(transaction, starting.change, estimatesAtStart);
        } else {
          await saveQueued(transaction, starting.queued);
          await savePlaces(transaction, starting.replaced);
          await saveResumeJoined(transaction, task);
        }
        return starting;
      }),
    );
  }

  async release(
    decide: (queue: readonly QueuedTask[], held: HeldForRelease) => Release,
    estimatesAtStart: EstimatesAtStart,
  ): Promise<Release> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        await holdStarts(transaction);
        const inQueue = await heldQueue(transaction);
        if (inQueue.length === 0) {
          return {
            started: [],
            startedEstimates: new Map(),
            refused: [],
            waiting: [],
            reasonsChanged: [],
            capResets: [],
          };
        }
        // The queued Tasks are held, so none changes state between the weighing and the save.
        const queued = await heldTasks(
          transaction,
          inQueue.map(({ taskId }) => taskId),
        );
        const running = await startedTasks(transaction);
        const read = new Set([...queued, ...running].map(({ id }) => id));
        const blockerIds = queued
          .flatMap(({ blockedBy }) => blockedBy)
          .filter((id) => !read.has(id));
        const release = decide(inQueue, {
          tasks: [...queued, ...running, ...(await tasksById(transaction, blockerIds))],
          fireAlarmOn: await this.fireAlarmOn(transaction),
          pausedInitiativeIds: await pausedInitiativeIds(transaction),
          initiativeWaits: await initiativeWaits(
            transaction,
            queued.flatMap(({ initiativeId }) => initiativeId ?? []),
          ),
        });
        for (const started of release.started) {
          await saveStarted(transaction, started, estimatesAtStart);
        }
        for (const { taskId } of release.refused) await removeQueued(transaction, taskId);
        for (const waiting of release.waiting) await saveQueued(transaction, waiting);
        return release;
      }),
    );
  }

  /** Whether the fire alarm is on, as the hold of Starts reads it on its own transaction. */
  protected async fireAlarmOn(transaction: Transaction): Promise<boolean> {
    return (await heldFireAlarm(transaction)).on;
  }

  async takeOut(taskId: string): Promise<boolean> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        await holdStarts(transaction);
        return removeQueued(transaction, taskId);
      }),
    );
  }

  async reorder(
    change: (queue: readonly QueuedTask[], blockers: QueuedBlockers) => QueueReordering,
  ): Promise<QueueReordering> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        await holdStarts(transaction);
        const reordering = change(await heldQueue(transaction), await queuedBlockers(transaction));
        await savePlaces(transaction, reordering.replaced);
        return reordering;
      }),
    );
  }
}

/**
 * Read in the hold of Starts, never holding the Initiative: Pause the Initiative holds it and then
 * its Tasks' rows, so it either pauses a Task this hold starts, or saved its mark before this reads.
 */
async function isInitiativePaused(
  transaction: Transaction,
  initiativeId: string | undefined,
): Promise<boolean> {
  if (initiativeId === undefined) return false;
  const [row] = await transaction
    .select({ pausedAt: initiatives.pausedAt })
    .from(initiatives)
    .where(eq(initiatives.id, initiativeId));
  return row?.pausedAt != null;
}

async function pausedInitiativeIds(transaction: Transaction): Promise<ReadonlySet<string>> {
  const rows = await transaction
    .select({ id: initiatives.id })
    .from(initiatives)
    .where(isNotNull(initiatives.pausedAt));
  return new Set(rows.map(({ id }) => id));
}

/**
 * What each of `initiativeIds` still waits for, worded as the waits holding its Tasks' Starts, read
 * in the hold of Starts on its transaction; an Initiative held by none is left out.
 */
async function initiativeWaits(
  transaction: Transaction,
  initiativeIds: readonly string[],
): Promise<Map<string, readonly Wait[]>> {
  const holding = await holdingWaitsOf(transaction, [...new Set(initiativeIds)]);
  return new Map([...holding].map(([id, records]) => [id, initiativeWaitHolds(records)]));
}

/** What the Task's Initiative still waits for; none for a Task in no Initiative. */
async function waitsOfInitiative(
  transaction: Transaction,
  initiativeId: string | undefined,
): Promise<readonly Wait[]> {
  if (initiativeId === undefined) return [];
  return (await initiativeWaits(transaction, [initiativeId])).get(initiativeId) ?? [];
}

/** Every started Task, read in the hold of Starts, which only a Start or a release changes. */
async function startedTasks(transaction: Transaction): Promise<Task[]> {
  const rows = await transaction.select().from(tasks).where(inTaskStates(STARTED_STATES));
  return rows.map(toTask);
}

/** The Tasks of `ids` there are, in no particular order. */
async function tasksById(transaction: Transaction, ids: readonly string[]): Promise<Task[]> {
  if (ids.length === 0) return [];
  const rows = await transaction
    .select()
    .from(tasks)
    .where(inArray(tasks.id, [...new Set(ids)]));
  return rows.map(toTask);
}

/** The Tasks of `ids`, held until the transaction ends, in id order as every hold of Tasks is. */
async function heldTasks(transaction: Transaction, ids: readonly string[]): Promise<Task[]> {
  const rows = await transaction
    .select()
    .from(tasks)
    .where(inArray(tasks.id, [...ids]))
    .orderBy(asc(tasks.id))
    .for("update");
  return rows.map(toTask);
}

async function heldQueue(transaction: Transaction): Promise<QueuedTask[]> {
  return (await transaction.select().from(queue)).map(toQueuedTask);
}

/** What each queued Task waits for, read in the hold of Starts, which holds the queue as it is. */
async function queuedBlockers(transaction: Transaction): Promise<QueuedBlockers> {
  const rows = await transaction
    .select({ taskId: tasks.id, blockedBy: tasks.blockedBy })
    .from(queue)
    .innerJoin(tasks, eq(tasks.id, queue.taskId));
  return new Map(rows.map(({ taskId, blockedBy }) => [taskId, blockedBy]));
}

async function savePlaces(
  transaction: Transaction,
  replaced: readonly QueuedTask[],
): Promise<void> {
  for (const { taskId, place } of replaced) {
    await transaction.update(queue).set({ place }).where(eq(queue.taskId, taskId));
  }
}

/** Keeps that the resume of a Task its Routine's cap parked joined the queue, as it joins it. */
async function saveResumeJoined(transaction: Transaction, task: Task): Promise<void> {
  const joined = resumeJoinedQueue(task);
  if (!joined) return;
  await transaction
    .update(tasks)
    .set({ routineRun: joined.routineRun })
    .where(eq(tasks.id, task.id));
}

/**
 * Saves the started Task, which leaves the queue if it was in it; a Task that starts (not a Parked
 * Task's resume) keeps its Usage estimate at start, over its last Start's.
 */
async function saveStarted(
  transaction: Transaction,
  started: TaskChange<TaskStarted | TaskResumed>,
  estimatesAtStart: EstimatesAtStart,
): Promise<void> {
  const { task, event, stateChange } = started;
  const estimate = event instanceof TaskStarted ? estimatesAtStart.get(task.id) : undefined;
  await transaction
    .update(tasks)
    .set({
      ...taskRowUpdate(task),
      ...(estimate &&
        stateChange && {
          usageEstimateAtStart: { startedAt: stateChange.at.toISOString(), ...estimate },
        }),
    })
    .where(eq(tasks.id, task.id));
  await keepStateChange(transaction, started);
  await removeQueued(transaction, task.id);
}

async function saveQueued(transaction: Transaction, queued: QueuedTask): Promise<void> {
  const row = {
    ...queued,
    queuedBy: toStarterRow(queued.queuedBy),
    reasons: [...queued.reasons],
    shortReasons: [...queued.shortReasons],
    usageShortReasons: [...queued.usageShortReasons],
    behind: [...queued.behind],
  };
  await transaction
    .insert(queue)
    .values(row)
    .onConflictDoUpdate({
      target: queue.taskId,
      set: {
        reasons: row.reasons,
        shortReasons: row.shortReasons,
        usageShortReasons: row.usageShortReasons,
        heldByOtherWork: row.heldByOtherWork,
        behind: row.behind,
      },
    });
  await keepQueueStay(transaction, queued);
}

/** Keeps the Task's stay in the queue: a new one as it joins, else why it waits when that changed. */
async function keepQueueStay(transaction: Transaction, queued: QueuedTask): Promise<void> {
  const [stay] = await transaction
    .select({ id: queueStays.id, joinedAt: queueStays.joinedAt, waits: queueStays.waits })
    .from(queueStays)
    .where(and(eq(queueStays.taskId, queued.taskId), isNull(queueStays.leftAt)))
    .orderBy(desc(queueStays.id))
    .limit(1);
  // A stay the release before ended is left open: the Task joined again since.
  if (stay?.joinedAt.getTime() !== queued.queuedAt.getTime()) {
    await transaction.insert(queueStays).values({
      taskId: queued.taskId,
      joinedAt: queued.queuedAt,
      waits: withQueueWait([], queued, queued.queuedAt),
    });
    return;
  }
  const waits = withQueueWait(stay.waits, queued, new Date());
  if (waits === stay.waits) return;
  await transaction.update(queueStays).set({ waits }).where(eq(queueStays.id, stay.id));
}

async function removeQueued(transaction: Transaction, taskId: string): Promise<boolean> {
  const removed = await transaction
    .delete(queue)
    .where(eq(queue.taskId, taskId))
    .returning({ queuedAt: queue.queuedAt });
  const [left] = removed;
  if (!left) return false;
  await transaction
    .update(queueStays)
    .set({ leftAt: new Date() })
    .where(
      and(
        eq(queueStays.taskId, taskId),
        eq(queueStays.joinedAt, left.queuedAt),
        isNull(queueStays.leftAt),
      ),
    );
  return true;
}

function toQueuedTask({
  taskId,
  place,
  queuedAt,
  queuedBy,
  reasons,
  shortReasons,
  usageShortReasons,
  heldByOtherWork,
  behind,
}: QueueRow): QueuedTask {
  return {
    taskId,
    place,
    queuedAt,
    queuedBy: starterOf(queuedBy),
    reasons,
    shortReasons,
    usageShortReasons,
    heldByOtherWork,
    behind,
  };
}
