import { Inject, Injectable } from "@nestjs/common";
import { eq, inArray } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { ThreadNotFound } from "../../domain/thread-not-found.js";
import type { UserRef } from "../../domain/user.js";
import {
  ChangesAllowedRepository,
  type ChangesAllowedOutcome,
  type ChangesSwitchedOff,
} from "../../ports/changes-allowed-repository.js";
import { changesAllowed, changesAllowedRequests } from "./changes-allowed.schema.js";
import { threads } from "./threads.schema.js";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

@Injectable()
export class PostgresChangesAllowedRepository extends ChangesAllowedRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async allowOrQueue(threadId: string, by: UserRef, at: Date): Promise<ChangesAllowedOutcome> {
    return this.holdingThread(threadId, async (transaction, answering) => {
      const allowed = await transaction
        .select({ threadId: changesAllowed.threadId })
        .from(changesAllowed)
        .where(eq(changesAllowed.threadId, threadId));
      if (allowed.length > 0) return "allowed";
      if (answering) {
        await transaction
          .insert(changesAllowedRequests)
          .values({ threadId, requestedAt: at, requestedBy: by })
          .onConflictDoNothing();
        return "queued";
      }
      await transaction.insert(changesAllowed).values({ threadId, allowedAt: at });
      await transaction
        .delete(changesAllowedRequests)
        .where(eq(changesAllowedRequests.threadId, threadId));
      return "allowed";
    });
  }

  async applyQueued(threadId: string, at: Date): Promise<UserRef | undefined> {
    return this.holdingThread(threadId, async (transaction, answering) => {
      if (answering) return undefined;
      const [request] = await transaction
        .delete(changesAllowedRequests)
        .where(eq(changesAllowedRequests.threadId, threadId))
        .returning({ by: changesAllowedRequests.requestedBy });
      if (!request) return undefined;
      await transaction
        .insert(changesAllowed)
        .values({ threadId, allowedAt: at })
        .onConflictDoNothing();
      return request.by;
    });
  }

  async switchOff(threadId: string): Promise<ChangesSwitchedOff> {
    return this.database.transaction(async (transaction) => {
      const switchedOff = await transaction
        .delete(changesAllowed)
        .where(eq(changesAllowed.threadId, threadId))
        .returning({ threadId: changesAllowed.threadId });
      const cancelled = await transaction
        .delete(changesAllowedRequests)
        .where(eq(changesAllowedRequests.threadId, threadId))
        .returning({ threadId: changesAllowedRequests.threadId });
      if (switchedOff.length > 0) return "switched-off";
      return cancelled.length > 0 ? "cancelled" : "none";
    });
  }

  async isAllowed(threadId: string): Promise<boolean> {
    const rows = await this.database
      .select({ threadId: changesAllowed.threadId })
      .from(changesAllowed)
      .where(eq(changesAllowed.threadId, threadId));
    return rows.length > 0;
  }

  async allowedAmong(threadIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (threadIds.length === 0) return new Set();
    const rows = await this.database
      .select({ threadId: changesAllowed.threadId })
      .from(changesAllowed)
      .where(inArray(changesAllowed.threadId, [...threadIds]));
    return new Set(rows.map(({ threadId }) => threadId));
  }

  async queuedAmong(threadIds: readonly string[]): Promise<ReadonlyMap<string, UserRef>> {
    if (threadIds.length === 0) return new Map();
    const rows = await this.database
      .select({ threadId: changesAllowedRequests.threadId, by: changesAllowedRequests.requestedBy })
      .from(changesAllowedRequests)
      .where(inArray(changesAllowedRequests.threadId, [...threadIds]));
    return new Map(rows.map(({ threadId, by }) => [threadId, by]));
  }

  /**
   * Runs `write` holding the Thread's row, as `ThreadRepository.update` does, so its state can't
   * change until the write is saved: an answer neither begins nor ends in between.
   */
  private async holdingThread<Result>(
    threadId: string,
    write: (transaction: Transaction, answering: boolean) => Promise<Result>,
  ): Promise<Result> {
    return this.database.transaction(async (transaction) => {
      const [thread] = await transaction
        .select({ state: threads.state })
        .from(threads)
        .where(eq(threads.id, threadId))
        .for("update");
      if (!thread) throw new ThreadNotFound(threadId);
      return write(transaction, thread.state === "answering");
    });
  }
}
