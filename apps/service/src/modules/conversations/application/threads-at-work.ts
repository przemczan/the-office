import { Injectable } from "@nestjs/common";
import { worksIn } from "../domain/people-working.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { ThreadRunner } from "./thread-runner.js";

/** Which Threads' people are working now: the sessions System health counts, and turns running. */
@Injectable()
export class ThreadsAtWork {
  constructor(
    private readonly repository: ThreadRepository,
    private readonly runner: ThreadRunner,
  ) {}

  /**
   * How many engine sessions are working now, in Stages, chats and Threads: each Thread answering
   * whose person works in it, as the Live view counts them (`worksIn`), so a Stage Thread waiting
   * on its Decision doesn't count.
   */
  async sessionsWorking(): Promise<number> {
    return (await this.repository.answering()).filter(worksIn).length;
  }

  /**
   * Whether the Thread's person is in a turn now, as the runner tracks it in memory: false for a
   * Thread waiting for the user or for a Decision's answer, and for one The Office doesn't know.
   */
  isTurnRunning(threadId: string): boolean {
    return this.runner.isTurnRunning(threadId);
  }

  /**
   * When the Thread's running turn began, as the Thread keeps it (`answeringSince`), so it holds
   * across a restart: undefined while it waits, for one The Office doesn't know, and for one
   * answering since before The Office kept it.
   */
  async turnStartedAt(threadId: string): Promise<Date | undefined> {
    const thread = await this.repository.find(threadId);
    return thread?.state === "answering" ? thread.answeringSince : undefined;
  }

  /**
   * Whether any Thread on the Task, its Stage Threads among them, has its person in a turn now, as
   * `isTurnRunning` tells it of each.
   */
  async isTurnRunningOnTask(taskId: string): Promise<boolean> {
    const threads = await this.repository.listIn({ kind: "task", taskId });
    return threads.some(({ id }) => this.runner.isTurnRunning(id));
  }
}
