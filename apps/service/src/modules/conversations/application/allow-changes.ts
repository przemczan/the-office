import { Injectable } from "@nestjs/common";
import type { Thread } from "../domain/thread.js";
import { ThreadRefused } from "../domain/thread-refused.js";
import type { UserRef } from "../domain/user.js";
import { ChangesAllowedRepository } from "../ports/changes-allowed-repository.js";
import { hasAllowChanges as hasTheSwitch } from "./allow-changes-switch.js";
import { ThreadRunner } from "./thread-runner.js";
import { ThreadService } from "./thread-service.js";

/** What the log says when switching changes off stopped the Caretaker answering. */
const STOPPED_BY_SWITCHING_OFF = "Changes were switched off, so the answer stopped.";

/**
 * Allow changes (spec §2.4): the user's switch, per Caretaker Thread, that lets the Caretaker reach
 * the whole workstation but secrets. Each switch ends the Thread's session, so the next message
 * starts one under the new rules, and is logged as a line naming the user who switched it. A new
 * Thread starts with it off. Switched on while the Caretaker answers, it is queued, and
 * `ThreadRunner` applies it as the answer ends, before any next turn starts.
 */
@Injectable()
export class AllowChanges {
  constructor(
    private readonly changesAllowed: ChangesAllowedRepository,
    private readonly threads: ThreadService,
    private readonly runner: ThreadRunner,
  ) {}

  /** Whether changes are allowed in the Thread; undefined for a Thread with no such switch. */
  async inThread(thread: Thread): Promise<boolean | undefined> {
    return hasTheSwitch(thread) ? this.changesAllowed.isAllowed(thread.id) : undefined;
  }

  /** `inThread` for each of a list's Threads, by its id, in one read. */
  async inThreads(threads: readonly Thread[]): Promise<ReadonlyMap<string, boolean | undefined>> {
    const switched = threads.filter(hasTheSwitch);
    const allowed = await this.changesAllowed.allowedAmong(switched.map(({ id }) => id));
    return new Map(
      threads.map((thread) => [
        thread.id,
        hasTheSwitch(thread) ? allowed.has(thread.id) : undefined,
      ]),
    );
  }

  /** Who asked for each of the Threads' queued switch-on, by its id: those with one alone. */
  async queuedIn(threads: readonly Thread[]): Promise<ReadonlyMap<string, UserRef>> {
    const switched = threads.filter(hasTheSwitch);
    if (switched.length === 0) return new Map();
    return this.changesAllowed.queuedAmong(switched.map(({ id }) => id));
  }

  /**
   * Allows changes in the Caretaker's Thread; refused in any other Thread. While the Caretaker is
   * answering it is queued instead, checked as it is written, and the answer goes on under the
   * rules it started with: `ThreadRunner` applies it as the answer ends, logged then. Otherwise
   * only the session waiting for the next message ends.
   */
  async allow(threadId: string, by: UserRef): Promise<Thread> {
    const thread = await this.threads.read(threadId);
    if (!hasTheSwitch(thread)) {
      throw new ThreadRefused([
        thread.startedByTool
          ? "Changes can't be allowed in a Thread a tool started."
          : "Only the Caretaker's chat has Allow changes.",
      ]);
    }
    if (await this.changesAllowed.isAllowed(threadId)) return thread;
    const outcome = await this.changesAllowed.allowOrQueue(threadId, by, new Date());
    if (outcome === "queued") return this.threads.read(threadId);
    await this.runner.endIdleSession(threadId);
    await this.threads.log(threadId, [{ kind: "changes-allowed", allowed: true, by }]);
    return this.threads.read(threadId);
  }

  /**
   * Switches changes off in the Thread: its session ends at once, an answer under way too, one
   * whose session is still opening included, and the Caretaker only reads again. A queued switch-on
   * is cancelled instead, unlogged, and the answer goes on. Nothing when neither was there.
   */
  async switchOff(threadId: string, by: UserRef): Promise<Thread> {
    const thread = await this.threads.read(threadId);
    const outcome = await this.changesAllowed.switchOff(threadId);
    if (outcome === "none") return thread;
    if (outcome === "cancelled") return this.threads.read(threadId);
    await this.runner.stopAnswering(threadId, STOPPED_BY_SWITCHING_OFF);
    await this.threads.log(threadId, [{ kind: "changes-allowed", allowed: false, by }]);
    return this.threads.read(threadId);
  }
}
