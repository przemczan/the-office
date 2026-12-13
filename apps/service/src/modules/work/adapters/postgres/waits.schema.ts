import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { WaitChangeKind, WaitRecordKind } from "../../domain/waits-for.js";
import type { AuthorRow } from "./work.schema.js";

/**
 * Who waits for whom between Ideas and Initiatives (spec 2.1.4, "Waits for"): each side an Idea's
 * or an Initiative's id, by its kind, as an id is unique across both tables. A table of its own, so
 * the release before reads Ideas and Initiatives as they were.
 */
export const waits = pgTable(
  "waits",
  {
    waitingKind: text("waiting_kind").$type<WaitRecordKind>().notNull(),
    waitingId: uuid("waiting_id").notNull(),
    waitsForKind: text("waits_for_kind").$type<WaitRecordKind>().notNull(),
    waitsForId: uuid("waits_for_id").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
    addedBy: jsonb("added_by").$type<AuthorRow>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.waitingId, table.waitsForId] }),
    index("waits_waits_for").on(table.waitsForId),
  ],
);

/**
 * The waits added, removed and carried over on shaping, kept for the History of the Idea or the
 * Initiative they changed with the other record's name as it was; a table of its own, so the
 * release before still reads `record_edits`.
 */
export const waitChanges = pgTable(
  "wait_changes",
  {
    /** In the order they were saved. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    recordKind: text("record_kind").$type<WaitRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    change: text("change").$type<WaitChangeKind>().notNull(),
    /** The record waited for, or the Initiative now waited for in place of a shaped Idea. */
    name: text("name").notNull(),
    /** The shaped Idea's title, for a change made by shaping it; null otherwise. */
    ideaTitle: text("idea_title"),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    changedBy: jsonb("changed_by").$type<AuthorRow>().notNull(),
  },
  (table) => [index("wait_changes_record").on(table.recordKind, table.recordId)],
);
