import type { HeldAtStart } from "../domain/task-start.js";
import type { QueuedTask, QueueReordering, QueueStay, Release, Starting } from "../domain/queue.js";
import type { QueuedBlockers } from "../domain/queue-order.js";
import type { Task } from "../domain/task.js";
import type { UsageEstimate } from "../domain/usage-estimate.js";
import type { Wait } from "../domain/wait.js";

/** What a release reads in the hold of Starts. */
export interface HeldForRelease {
  /**
   * The Tasks a release weighs: the queued ones, every started one, and those the queued ones wait
   * for, whatever their state; no other.
   */
  readonly tasks: readonly Task[];
  readonly fireAlarmOn: boolean;
  /** The Initiatives paused, whose Tasks wait until each is resumed. */
  readonly pausedInitiativeIds: ReadonlySet<string>;
  /**
   * By Initiative id, the waits holding each waiting Initiative's Tasks (an Idea or an Initiative
   * not yet Done); an Initiative held by none is left out.
   */
  readonly initiativeWaits: ReadonlyMap<string, readonly Wait[]>;
}

/**
 * The Usage estimate each Task would start with, by Task id, read before the hold: a Task that
 * starts (TaskStarted, not a Parked Task's resume) keeps its estimate with the time it started, in
 * the Start's transaction, over the one its last Start kept.
 */
export type EstimatesAtStart = ReadonlyMap<string, UsageEstimate>;

/**
 * Where Start and the queue are kept. Start, every release and every change of the queue hold
 * Starts until saved, so two never count the same free desk or take the same place.
 */
export abstract class QueueRepository {
  /** The queue, in no particular order. */
  abstract list(): Promise<readonly QueuedTask[]>;

  /** Each time the Task was in the queue since that is kept, the first first. */
  abstract staysOf(taskId: string): Promise<readonly QueueStay[]>;

  /**
   * Start: `decide` weighs the Task with every started Task, the Tasks it waits for, the fire alarm,
   * whether its Initiative is paused, what its Initiative waits for, the queue and what each queued
   * Task waits for, read in the hold; then the started Task is saved, or its place in the queue with
   * the places its joining changed. Throws TaskNotFound when there is no such Task.
   */
  abstract start(
    id: string,
    decide: (
      task: Task,
      held: HeldAtStart,
      queue: readonly QueuedTask[],
      blockers: QueuedBlockers,
    ) => Starting,
    estimatesAtStart: EstimatesAtStart,
  ): Promise<Starting>;

  /**
   * A release: `decide` weighs the queue against its Tasks, the started ones and those they wait
   * for, the fire alarm, the paused Initiatives and the waiting Initiatives' waits read in the hold;
   * the Tasks it starts are saved and leave the queue with those refused, and those still waiting
   * keep their new reasons.
   */
  abstract release(
    decide: (queue: readonly QueuedTask[], held: HeldForRelease) => Release,
    estimatesAtStart: EstimatesAtStart,
  ): Promise<Release>;

  /** Takes the Task out of the queue; whether it was in it. */
  abstract takeOut(taskId: string): Promise<boolean>;

  /**
   * Saves the places `change` gives the queued Tasks, from the queue and what each queued Task waits
   * for as held, and answers what the change did.
   */
  abstract reorder(
    change: (queue: readonly QueuedTask[], blockers: QueuedBlockers) => QueueReordering,
  ): Promise<QueueReordering>;
}
