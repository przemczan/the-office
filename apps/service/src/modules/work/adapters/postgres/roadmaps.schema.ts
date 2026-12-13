import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { RoadmapItemChangeKind } from "../../domain/roadmap.js";
import type { WaitRecordKind } from "../../domain/waits-for.js";
import type { AuthorRow } from "./work.schema.js";

/**
 * A whole plan in one place (spec 2.1.7): its name, one-line goal and the Projects it covers. It has
 * no state but archived; it is never deleted.
 */
export const roadmaps = pgTable("roadmaps", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  goal: text("goal").notNull(),
  projectIds: text("project_ids").array().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  createdBy: jsonb("created_by").$type<AuthorRow>().notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  archivedBy: jsonb("archived_by").$type<AuthorRow>(),
  restoredAt: timestamp("restored_at", { withTimezone: true }),
  restoredBy: jsonb("restored_by").$type<AuthorRow>(),
});

/**
 * The Ideas and Initiatives a Roadmap holds, each by its kind and id, in at most one Roadmap (the
 * unique index). `position` orders items added at the same moment; an Initiative that takes its
 * Idea's place keeps the Idea's `added_at` and `position`.
 */
export const roadmapItems = pgTable(
  "roadmap_items",
  {
    roadmapId: uuid("roadmap_id")
      .notNull()
      .references(() => roadmaps.id),
    recordKind: text("record_kind").$type<WaitRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    position: integer("position").notNull().generatedByDefaultAsIdentity(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
    addedBy: jsonb("added_by").$type<AuthorRow>().notNull(),
  },
  (table) => [
    uniqueIndex("roadmap_items_record").on(table.recordId),
    index("roadmap_items_roadmap").on(table.roadmapId),
  ],
);

/**
 * Each move of an Idea or an Initiative into or out of a Roadmap, kept for its History with the
 * Roadmap's name as it was.
 */
export const roadmapItemChanges = pgTable(
  "roadmap_item_changes",
  {
    /** In the order they were saved. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    recordKind: text("record_kind").$type<WaitRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    change: text("change").$type<RoadmapItemChangeKind>().notNull(),
    roadmapId: uuid("roadmap_id").notNull(),
    roadmapName: text("roadmap_name").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    changedBy: jsonb("changed_by").$type<AuthorRow>().notNull(),
  },
  (table) => [index("roadmap_item_changes_record").on(table.recordKind, table.recordId)],
);
