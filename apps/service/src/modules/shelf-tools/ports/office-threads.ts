import type { MessageLine, ThreadHome, ThreadLine } from "../domain/thread-and-attachment-read.js";

/** The Threads on Tasks and Initiatives. A chat's Thread is an unknown one here. */
export abstract class OfficeThreads {
  /** The newest started first. */
  abstract on(home: ThreadHome): Promise<readonly ThreadLine[]>;
  /** Undefined for an unknown Thread. */
  abstract homeOf(threadId: string): Promise<ThreadHome | undefined>;
  /** In order, those after the message `after`; undefined for an unknown Thread or message. */
  abstract messagesOf(
    threadId: string,
    after: string | undefined,
    limit: number,
  ): Promise<{ readonly messages: readonly MessageLine[]; readonly more: boolean } | undefined>;
}
