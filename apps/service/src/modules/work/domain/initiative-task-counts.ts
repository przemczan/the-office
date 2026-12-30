import type { Task, TaskState } from "./task.js";

/**
 * How many of an Initiative's Tasks are in one state in one Project, archived ones too, counted by
 * the store.
 */
export interface InitiativeTaskCount {
  readonly initiativeId: string;
  readonly projectId: string;
  readonly state: TaskState;
  readonly count: number;
  /** When the first of these Tasks was added. */
  readonly firstAddedAt: Date;
}

/** One of an Initiative's Tasks by its id and its Project alone. */
export interface InitiativeTaskId {
  readonly id: string;
  readonly projectId: string;
}

/** An Initiative's Publishing Task, as whether it has started is judged (startedPublishingTask). */
export type InitiativePublishingTask = Pick<Task, "projectId" | "state" | "madeFor"> & {
  readonly initiativeId: string;
};

/**
 * Each Initiative's counts, by its id, in the order given: with each in the order its first Task was
 * added, the Projects an Initiative spans (initiativeProjectIds) keep the order their Tasks came.
 */
export function taskCountsByInitiative(
  counts: readonly InitiativeTaskCount[],
): ReadonlyMap<string, readonly InitiativeTaskCount[]> {
  const byInitiative = new Map<string, InitiativeTaskCount[]>();
  for (const counted of counts) {
    const ofInitiative = byInitiative.get(counted.initiativeId) ?? [];
    ofInitiative.push(counted);
    byInitiative.set(counted.initiativeId, ofInitiative);
  }
  return byInitiative;
}
