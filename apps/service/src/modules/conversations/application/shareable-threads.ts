import { Injectable } from "@nestjs/common";
import { isPersonsChat, isPersonsThread, type Thread } from "../domain/thread.js";
import { latestWriter } from "../domain/message.js";
import type { UserRef } from "../domain/user.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { ThreadService } from "./thread-service.js";

/** A Thread a user may share a tab with, as the page bridge names it. */
export interface ShareableThread {
  readonly id: string;
  readonly kind: "chat" | "task";
  /** Undefined before the Thread's first message. */
  readonly title: string | undefined;
  /** The key of the Role of the person in it. */
  readonly roleKey: string;
  readonly taskId: string | undefined;
}

/**
 * The Threads the page bridge shares a tab with (spec 2.16): a person's chat, or a person's own
 * Thread on a Task; never a Stage Thread, a Consultation, an Initiative's Thread or one a Shelf tool
 * started (spec 2.19.1). Also whom a
 * Thread belongs to, which the page bridge checks on every call.
 */
@Injectable()
export class ShareableThreads {
  constructor(
    private readonly repository: ThreadRepository,
    private readonly threads: ThreadService,
  ) {}

  /** The Thread when a tab may be shared with it; undefined when there is none, or it can't be. */
  async find(threadId: string): Promise<ShareableThread | undefined> {
    const thread = await this.repository.find(threadId);
    return thread && shareable(thread);
  }

  /**
   * The user the Thread belongs to: whoever wrote its newest user message, the user the person in
   * it is working for. Undefined when no user wrote one.
   */
  async belongsTo(threadId: string): Promise<UserRef | undefined> {
    return latestWriter(await this.repository.messages(threadId)) ?? undefined;
  }

  /** Logs The Office's line in the Thread that its tab was shared, or that the share ended. */
  async logLine(threadId: string, text: string): Promise<void> {
    await this.threads.log(threadId, [{ kind: "shared-tab-line", text }]);
  }
}

function shareable(thread: Thread): ShareableThread | undefined {
  if (thread.startedByTool) return undefined;
  const base = { id: thread.id, title: thread.title, roleKey: thread.roleKey };
  if (isPersonsChat(thread)) return { ...base, kind: "chat", taskId: undefined };
  if (isPersonsThread(thread) && thread.home.kind === "task") {
    return { ...base, kind: "task", taskId: thread.home.taskId };
  }
  return undefined;
}
