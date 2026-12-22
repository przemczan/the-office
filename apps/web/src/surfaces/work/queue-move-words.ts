import type { MovedInQueue, TaskTiedInQueue } from "@the-office/contracts";

/**
 * What a move in the queue says of the blockers and waiting Tasks tied to those moved: which moved
 * along, else which kept their place and stopped it short. Undefined when none is tied to them.
 */
export function queueMoveWords({ movedAlong, stayedWith }: MovedInQueue): string | undefined {
  return movedAlong.length > 0 ? movedAlongWords(movedAlong) : stayedWithWords(stayedWith);
}

function movedAlongWords(tasks: readonly TaskTiedInQueue[]): string {
  const { blockers, waiting } = byTie(tasks);
  const [only] = tasks;
  if (tasks.length === 1 && only) {
    return only.as === "blocker"
      ? `Moved with its blocker, ${only.title}.`
      : `Moved with ${only.title}, which waits for it.`;
  }
  if (waiting === 0) return `Moved with its ${blockers} blockers.`;
  if (blockers === 0) return `Moved with ${waiting} Tasks that wait for it.`;
  return `Moved with ${tasks.length} Tasks that block it or wait for it.`;
}

function stayedWithWords(tasks: readonly TaskTiedInQueue[]): string | undefined {
  const { blockers, waiting } = byTie(tasks);
  const [only] = tasks;
  if (!only) return undefined;
  if (tasks.length === 1) {
    return only.as === "blocker"
      ? `It stays below its blocker, ${only.title}.`
      : `It stays above ${only.title}, which waits for it.`;
  }
  if (waiting === 0) return `It stays below its ${blockers} blockers.`;
  if (blockers === 0) return `It stays above ${waiting} Tasks that wait for it.`;
  return `It stays with ${tasks.length} Tasks that block it or wait for it.`;
}

function byTie(tasks: readonly TaskTiedInQueue[]): {
  readonly blockers: number;
  readonly waiting: number;
} {
  const blockers = tasks.filter(({ as }) => as === "blocker").length;
  return { blockers, waiting: tasks.length - blockers };
}
