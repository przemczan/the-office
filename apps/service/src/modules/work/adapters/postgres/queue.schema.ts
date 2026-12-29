import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { QueueStayWait } from "../../domain/queue.js";
import { tasks, type StarterRow } from "./work.schema.js";

/**
 * The one Office-wide queue for Start: a row per queued Task. Every write holds Starts, so places
 * stay distinct without an index that a renumbering would trip over.
 */
export const queue = pgTable("queue", {
  taskId: uuid("task_id")
    .primaryKey()
    .references(() => tasks.id),
  place: integer("place").notNull(),
  queuedAt: timestamp("queued_at", { withTimezone: true }).notNull(),
  /** Who asked for the Start that queued it; the user, unnamed, for one queued before users. */
  queuedBy: jsonb("queued_by").$type<StarterRow>().notNull(),
  reasons: text("reasons")
    .array()
    .notNull()
    .default(sql`'{}'`),
  /** The short reason of each of `reasons`, in the same order; none until a release on a row queued before them. */
  shortReasons: text("short_reasons")
    .array()
    .notNull()
    .default(sql`'{}'`),
  /** The short reasons among `short_reasons` that are usage's; none until a release on a row queued before them. */
  usageShortReasons: text("usage_short_reasons")
    .array()
    .notNull()
    .default(sql`'{}'`),
  /** Whether other work holds it (`Wait.otherWork`); false until a release on a row queued before it. */
  heldByOtherWork: boolean("held_by_other_work").notNull().default(false),
  /** The Tasks it was queued behind for an Overlap; a Task is dropped, never deleted, so ids hold. */
  behind: uuid("behind")
    .array()
    .notNull()
    .default(sql`'{}'`),
});

/**
 * Each time a Task joined the queue, kept once it left, for its Timeline (spec 2.1.8): the queue
 * itself keeps only who is in it now. A stay the release before ended has no `left_at`; the Task's
 * state changes then tell when it started.
 */
export const queueStays = pgTable(
  "queue_stays",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
    leftAt: timestamp("left_at", { withTimezone: true }),
    /** Why it waited, in order: one more each time its short reasons changed. */
    waits: jsonb("waits").$type<readonly QueueStayWait[]>().notNull(),
  },
  (table) => [index("queue_stays_task").on(table.taskId)],
);
