import { Injectable } from "@nestjs/common";
import { SessionStops, SessionThreads, ShareableThreads } from "../../../conversations/index.js";
import { Threads, type ShareableThread } from "../../ports/threads.js";

/** Conversations' Threads for the page bridge, through its public services. */
@Injectable()
export class ConversationsThreads extends Threads {
  constructor(
    private readonly shareableThreads: ShareableThreads,
    private readonly sessionThreads: SessionThreads,
    private readonly stops: SessionStops,
  ) {
    super();
  }

  async shareable(threadId: string): Promise<ShareableThread | undefined> {
    const thread = await this.shareableThreads.find(threadId);
    if (!thread) return undefined;
    return thread.kind === "chat"
      ? {
          id: thread.id,
          kind: "chat",
          title: thread.title ?? "a new conversation",
          path: `/now?chat=${encodeURIComponent(thread.roleKey)}&thread=${thread.id}`,
        }
      : {
          id: thread.id,
          kind: "task",
          title: thread.title ?? "a new conversation",
          path: `/tasks/${thread.taskId ?? ""}?taskThread=${thread.id}`,
        };
  }

  inSession(sessionId: string): Promise<string | undefined> {
    return this.sessionThreads.threadInSession(sessionId);
  }

  async belongsTo(threadId: string): Promise<string | undefined> {
    return (await this.shareableThreads.belongsTo(threadId))?.userId;
  }

  personInSession(sessionId: string): Promise<string | undefined> {
    return this.sessionThreads.personInSession(sessionId);
  }

  stopSignalOf(sessionId: string): AbortSignal {
    return this.stops.signalOf(sessionId);
  }

  logLine(threadId: string, text: string): Promise<void> {
    return this.shareableThreads.logLine(threadId, text);
  }
}
