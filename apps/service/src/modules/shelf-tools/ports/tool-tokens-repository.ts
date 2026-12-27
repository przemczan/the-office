import type { ThreadCount, UsedByEntry } from "../domain/tool-tokens.js";

/** A Task a tool started, or a person in a Thread the tool started. */
export interface StartedTask {
  readonly toolId: string;
  /** The question that Thread is for; null for one the tool started itself. */
  readonly questionId: string | null;
  readonly taskId: string;
  readonly at: Date;
  /** Whether it waits in the queue. */
  readonly queued: boolean;
}

/** What each tool used of its office days (spec §2.19.1, "The daily token limit"). */
export abstract class ToolTokensRepository {
  /**
   * Adds what the Thread used since its last count to the day, whatever comes at once or twice;
   * answers the tool it counts toward, or undefined for a Thread that counts toward none.
   */
  abstract count(count: ThreadCount, day: string): Promise<string | undefined>;
  abstract usedOn(toolId: string, day: string): Promise<number>;
  /** What used the day's tokens, the most first. */
  abstract usedBy(toolId: string, day: string): Promise<readonly UsedByEntry[]>;
  /** Has the Task count from now on, unless it does already. */
  abstract startTask(task: StartedTask): Promise<void>;
  /** The Task runs, so it no longer waits in the queue. */
  abstract taskRuns(taskId: string): Promise<void>;
  /** Forgets a Task that left the queue without having started. */
  abstract forgetQueued(taskId: string): Promise<void>;
  /** The Task counts no more. */
  abstract endTask(taskId: string, at: Date): Promise<void>;
  /** Keeps that the user is told on this day that the tool used its limit; whether they weren't yet. */
  abstract markLimitTold(toolId: string, day: string): Promise<boolean>;
  /** Deletes the days before `day`, and what ended before `time`. */
  abstract deleteBefore(day: string, time: Date): Promise<void>;
}
