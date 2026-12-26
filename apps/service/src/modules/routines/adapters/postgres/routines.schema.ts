import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  RoutinePriority,
  RoutinePublishing,
  RoutineTaskKind,
  RoutineUser,
  UsageCap,
} from "../../domain/routine.js";
import type { Schedule } from "../../domain/schedule.js";

/**
 * Each Routine (spec §2.20). Its Project and its Pipeline are other modules' records, named by id
 * alone.
 */
export const routines = pgTable(
  "routines",
  {
    id: uuid("id").primaryKey(),
    projectId: text("project_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    kind: text("kind").$type<RoutineTaskKind>().notNull(),
    priority: text("priority").$type<RoutinePriority>().notNull(),
    plan: text("plan").notNull(),
    filesToChange: jsonb("files_to_change").$type<readonly string[]>().notNull(),
    definitionOfDone: jsonb("definition_of_done").$type<readonly string[]>().notNull(),
    pipelineId: text("pipeline_id").notNull(),
    schedule: jsonb("schedule").$type<Schedule>().notNull(),
    usageCap: jsonb("usage_cap").$type<UsageCap>().notNull(),
    publishing: text("publishing").$type<RoutinePublishing>().notNull(),
    autoMode: boolean("auto_mode").notNull(),
    /** Null while it is Off. */
    onSince: timestamp("on_since", { withTimezone: true }),
    /** Both null while it is Not confirmed. */
    confirmedBy: jsonb("confirmed_by").$type<RoutineUser>(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    confirmablePartsSavedAt: timestamp("confirmable_parts_saved_at", {
      withTimezone: true,
    }).notNull(),
    scheduleSavedAt: timestamp("schedule_saved_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("routines_project_title").on(table.projectId, sql`lower(${table.title})`),
    index("routines_pipeline").on(table.pipelineId),
  ],
);
