import { jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import type { UserRef } from "../../domain/user.js";
import { threads } from "./threads.schema.js";

/**
 * The Caretaker Threads the user allowed changes in (spec §2.4): a Thread missing here only reads,
 * as every new one does. A switch-on waiting for an answer to end is kept apart, in
 * `changes_allowed_requests`, so a release that doesn't know it never reads such a Thread allowed.
 */
export const changesAllowed = pgTable("changes_allowed", {
  threadId: uuid("thread_id")
    .primaryKey()
    .references(() => threads.id, { onDelete: "cascade" }),
  allowedAt: timestamp("allowed_at", { withTimezone: true }).notNull(),
});

/**
 * Allow changes pressed while the Caretaker answered (spec §2.4.1): queued, it applies as the
 * answer ends, before any next turn starts; Switch off cancels it.
 */
export const changesAllowedRequests = pgTable("changes_allowed_requests", {
  threadId: uuid("thread_id")
    .primaryKey()
    .references(() => threads.id, { onDelete: "cascade" }),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull(),
  requestedBy: jsonb("requested_by").$type<UserRef>().notNull(),
});
