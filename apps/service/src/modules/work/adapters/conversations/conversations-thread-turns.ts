import { Injectable } from "@nestjs/common";
import { ThreadsAtWork } from "../../../conversations/index.js";
import { ThreadTurns } from "../../ports/thread-turns.js";

/**
 * Whether a Thread has a turn running, as Conversations' ThreadsAtWork tracks it in memory, and
 * when its running turn began, as the Thread keeps it.
 */
@Injectable()
export class ConversationsThreadTurns extends ThreadTurns {
  constructor(private readonly threads: ThreadsAtWork) {
    super();
  }

  async isTurnRunning(threadId: string): Promise<boolean> {
    return this.threads.isTurnRunning(threadId);
  }

  async isTurnRunningOnTask(taskId: string): Promise<boolean> {
    return this.threads.isTurnRunningOnTask(taskId);
  }

  turnStartedAt(threadId: string): Promise<Date | undefined> {
    return this.threads.turnStartedAt(threadId);
  }
}
