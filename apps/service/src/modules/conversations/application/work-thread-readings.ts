import { Injectable } from "@nestjs/common";
import { readEach } from "../../../platform/database/fan-out.js";
import { RoleCards } from "../../people/index.js";
import type { Message } from "../domain/message.js";
import type { Home, Thread } from "../domain/thread.js";
import { messageInHistory } from "../domain/thread-history-words.js";
import { DrawnPartsText } from "../ports/drawn-parts-text.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { historyRecordsOf, personWords } from "./history-records.js";

/** The homes whose Threads are read here: never a chat, nor an Experiment. */
export type WorkHome = Extract<Home, { readonly kind: "task" | "initiative" }>;

/** A Thread on a Task or an Initiative. */
export interface WorkThread {
  readonly id: string;
  readonly home: WorkHome;
  readonly kind: "person" | "stage" | "consultation";
  /** Null before its first message. */
  readonly title: string | null;
  /** Who the Thread is with, as "Jim, the Developer". */
  readonly person: string;
  readonly startedAt: Date;
}

export interface WorkThreadMessage {
  readonly id: string;
  readonly at: Date;
  /** As "the user Ann", "Jim, the Developer" or "The Office". */
  readonly writtenBy: string;
  readonly text: string;
}

/** Some of a Thread's messages, in order, and whether more follow. */
export interface WorkThreadMessages {
  readonly messages: readonly WorkThreadMessage[];
  readonly more: boolean;
}

/**
 * What was said and decided in a Thread. Left out: tool calls and their refusals, and The Office's
 * lines about the session, some of which hold its Brief.
 */
const SAID_KINDS = [
  "user",
  "person",
  "handover-note",
  "decision",
  "decision-answer",
  "consultation-line",
  "proposal",
  "link-card",
  "idea",
  "failure",
  "held",
] as const satisfies readonly Message["kind"][];

/**
 * The Threads on Tasks and Initiatives as the Tool shelf reads them for a tool (spec 2.19.1,
 * "Threads and Attachments"). A person's chat with the user answers as a Thread that isn't there.
 */
@Injectable()
export class WorkThreadReadings {
  constructor(
    private readonly threads: ThreadRepository,
    private readonly roleCards: RoleCards,
    private readonly drawnParts: DrawnPartsText,
  ) {}

  /** The Threads on it, the newest started first; none when there is no such Task or Initiative. */
  async threadsOn(home: WorkHome): Promise<readonly WorkThread[]> {
    const threads = await this.threads.listIn(home);
    return readEach(threads, (thread) => this.workThread(thread, home));
  }

  /** Where the Thread is; undefined for an unknown one, and for one on no Task or Initiative. */
  async homeOf(threadId: string): Promise<WorkHome | undefined> {
    const thread = await this.threads.find(threadId);
    return thread && workHomeOf(thread);
  }

  /**
   * What was said in the Thread, `limit` messages at most, those after `after` only when given.
   * Undefined where `homeOf` is, and when `after` is no message of the Thread.
   */
  async messagesOf(
    threadId: string,
    after: string | undefined,
    limit: number,
  ): Promise<WorkThreadMessages | undefined> {
    const thread = await this.threads.find(threadId);
    if (!thread || !workHomeOf(thread)) return undefined;
    // One past the page tells whether another follows.
    const read = await this.threads.messagesOfKinds(threadId, SAID_KINDS, after, limit + 1);
    if (!read) return undefined;
    const page = read.slice(0, limit);
    const records = await historyRecordsOf(
      page.map((message) => ({ thread, message })),
      this.threads,
      this.roleCards,
      this.drawnParts,
    );
    return {
      messages: page.map((message) => {
        const { id, at, speaker, text } = messageInHistory(message, records);
        return { id, at, writtenBy: speaker, text };
      }),
      more: read.length > limit,
    };
  }

  private async workThread(thread: Thread, home: WorkHome): Promise<WorkThread> {
    const { id, roleKey, title, startedAt } = thread;
    return {
      id,
      home,
      kind: thread.consultation ? "consultation" : thread.stageThread ? "stage" : "person",
      title: title ?? null,
      person: (await personWords(roleKey, this.roleCards)) ?? roleKey,
      startedAt,
    };
  }
}

function workHomeOf({ home }: Thread): WorkHome | undefined {
  return home.kind === "task" || home.kind === "initiative" ? home : undefined;
}
