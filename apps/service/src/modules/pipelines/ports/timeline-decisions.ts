import type { TaskDecisionTimes } from "../domain/task-timeline.js";

/**
 * When each Decision a Task's Stages waited on was asked and answered, in Conversations, for its
 * Timeline (spec §2.1.8); the composition root binds it.
 */
export abstract class TimelineDecisions {
  /** The first asked first; none of a person's own Thread, which no Stage waits on. */
  abstract timesOn(taskId: string): Promise<readonly TaskDecisionTimes[]>;
}
