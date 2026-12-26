import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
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
import type { FindingHow } from "../../domain/routine-finding.js";
import type { RoutineRunStart, RunNowBy } from "../../domain/routine-run.js";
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
    /** Its runs' (`RoutineRunRepository`), not a save's: null until it was first due. */
    lastDueAt: timestamp("last_due_at", { withTimezone: true }),
    /** Why it couldn't start, as the user was last told; null once a run has started. */
    toldCouldNotStart: text("told_could_not_start"),
  },
  (table) => [
    uniqueIndex("routines_project_title").on(table.projectId, sql`lower(${table.title})`),
    index("routines_pipeline").on(table.pipelineId),
  ],
);

/** The runs of each Routine (spec §2.20, "Runs"). A Task is Work's record, named by id alone. */
export const routineRuns = pgTable(
  "routine_runs",
  {
    id: uuid("id").primaryKey(),
    routineId: uuid("routine_id")
      .notNull()
      .references(() => routines.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    dueTimes: integer("due_times").notNull(),
    /** Null for a run that came due. */
    ranBy: jsonb("ran_by").$type<RunNowBy>(),
    start: text("start").$type<RoutineRunStart["kind"]>().notNull(),
    taskId: uuid("task_id"),
    /** The Task a Skipped run found open; null for any other. */
    openTaskId: uuid("open_task_id"),
    /** Why it couldn't start; null for any other. */
    reasons: jsonb("reasons").$type<readonly string[]>(),
  },
  (table) => [
    uniqueIndex("routine_runs_routine_number").on(table.routineId, table.number),
    uniqueIndex("routine_runs_task").on(table.taskId),
  ],
);

/**
 * What each run found (spec §2.20, "Findings"), by its run's number, as findings outlive the runs
 * that are forgotten. The Tasks are Work's records, named by id alone.
 */
export const routineFindings = pgTable(
  "routine_findings",
  {
    routineId: uuid("routine_id")
      .notNull()
      .references(() => routines.id, { onDelete: "cascade" }),
    runNumber: integer("run_number").notNull(),
    key: text("key").notNull(),
    how: text("how").$type<FindingHow>().notNull(),
    taskId: uuid("task_id").notNull(),
    /** Null unless it came back. */
    cameBackFromTaskId: uuid("came_back_from_task_id"),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.routineId, table.runNumber, table.key] }),
    index("routine_findings_task").on(table.taskId),
  ],
);
