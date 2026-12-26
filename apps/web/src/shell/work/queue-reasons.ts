import type { QueuedTask } from "@the-office/contracts";
import { timeMarkWords } from "../time.ts";
import { TASK_STATE_NAMES } from "./work-words.ts";

// The service words each blocker's reason this way: `blockedProblems` in
// apps/service/src/modules/work/domain/task-dependencies.ts.
const BLOCKER_REASON_START = "Blocked by ";

/** One wait that holds a queued Task: its full reason and its short reason. */
export interface QueueReason {
  readonly reason: string;
  readonly short: string;
}

/**
 * Every wait a queued Task waits for, in their order. A Task queued before short reasons has none
 * until the queue's next release, so its full reason stands in.
 */
export function queueReasonsOf({
  reasons,
  shortReasons,
}: Pick<QueuedTask, "reasons" | "shortReasons">): readonly QueueReason[] {
  return reasons.map((reason, at) => ({
    reason: timeMarkWords(reason),
    short: timeMarkWords(shortReasons[at] ?? reason),
  }));
}

/**
 * The waits a queued Task waits for, but for its blockers, in their order: a board card names its
 * blockers in its own "Blocked by" line already.
 */
export function reasonsBesideBlockers(
  queued: Pick<QueuedTask, "reasons" | "shortReasons">,
): readonly QueueReason[] {
  return queueReasonsOf(queued).filter(({ reason }) => !reason.startsWith(BLOCKER_REASON_START));
}

/** The short reasons, each once: the same cap on two engines reads the same. */
export function distinctShortReasons(reasons: readonly QueueReason[]): readonly string[] {
  return [...new Set(reasons.map(({ short }) => short))];
}

/** The short reasons of the usage waits alone, such as a Routine's cap, each once. */
export function usageReasonsOf({
  usageShortReasons,
}: Pick<QueuedTask, "usageShortReasons">): readonly string[] {
  return [...new Set(usageShortReasons.map((reason) => timeMarkWords(reason)))];
}

/**
 * How a Parked Task reads with what holds its queued resume (spec §2.20, "Parked by the cap"):
 * "Parked · Routine's cap (50% of the 5-hour window) · resumes 14:30".
 */
export function parkedWords(reasons: readonly string[]): string {
  return [TASK_STATE_NAMES.parked, ...reasons].join(" · ");
}
