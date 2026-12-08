import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type {
  GitStateMadeBy,
  GitStateOperationKind,
  GitStateOperationOutcome,
  GitStateSnapshot,
} from "../../domain/git-state-operation.js";

/**
 * Each git-state operation, a Task's or a Project's: what it acted on, why, who made, asked for and
 * allowed it (by ids, never names), the state before and after, and how it ended. No reference to
 * the Project or the Task: Work owns Tasks, and a record outlives what it names.
 */
export const gitStateOperations = pgTable(
  "git_state_operations",
  {
    id: uuid("id").primaryKey(),
    projectId: text("project_id").notNull(),
    taskId: uuid("task_id"),
    operation: text("operation").$type<GitStateOperationKind>().notNull(),
    folder: text("folder"),
    branch: text("branch"),
    why: text("why").notNull(),
    madeBy: jsonb("made_by").$type<GitStateMadeBy>().notNull(),
    askedBy: text("asked_by"),
    allowedBy: text("allowed_by"),
    before: jsonb("before").$type<GitStateSnapshot>().notNull(),
    after: jsonb("after").$type<GitStateSnapshot>(),
    outcome: text("outcome").$type<GitStateOperationOutcome>().notNull(),
    detail: text("detail"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    index("git_state_operations_project_newest").on(table.projectId, table.startedAt.desc()),
    index("git_state_operations_task").on(table.taskId, table.startedAt),
  ],
);
