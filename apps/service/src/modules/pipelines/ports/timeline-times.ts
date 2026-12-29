import type { TaskTimes } from "../domain/task-timeline.js";

/**
 * When a Task moved between states and when it was in the queue, in Work, for its Timeline (spec
 * §2.1.8); the composition root binds it.
 */
export abstract class TimelineTimes {
  abstract timesOf(taskId: string): Promise<TaskTimes>;
}
