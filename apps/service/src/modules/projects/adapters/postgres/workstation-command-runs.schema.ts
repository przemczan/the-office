import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { CommandOutcome } from "../../domain/command-run.js";

/**
 * Each Workstation command an Agent ran: what, why, who asked and approved, how it ended and its
 * masked output. No reference to the Project or the Task: Work owns Tasks, and a record outlives
 * what it names.
 */
export const workstationCommandRuns = pgTable(
  "workstation_command_runs",
  {
    id: uuid("id").primaryKey(),
    projectId: text("project_id").notNull(),
    commandLine: text("command_line").notNull(),
    why: text("why").notNull(),
    askedByRoleKey: text("asked_by_role_key").notNull(),
    askedByName: text("asked_by_name").notNull(),
    approvedBy: text("approved_by"),
    threadId: text("thread_id").notNull(),
    taskId: uuid("task_id"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    outcome: text("outcome").$type<CommandOutcome>().notNull(),
    exitCode: integer("exit_code"),
    output: text("output").notNull(),
  },
  (table) => [
    index("workstation_command_runs_project_newest").on(table.projectId, table.startedAt.desc()),
  ],
);
