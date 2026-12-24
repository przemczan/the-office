import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { CiBranchGroup } from "../../domain/ci-failure.js";
import type { FailedCiJob } from "../../domain/ci-failure-task.js";
import type { CiFailureOutcome } from "../../domain/ci-failure-record.js";

/**
 * The failed CI runs a Project's setting made count, one row per run and attempt: the unique key
 * claims a failure before its Task is made, so none makes two. The Task is named by id alone, as
 * Work keeps it.
 */
export const ciFailures = pgTable(
  "ci_failures",
  {
    id: uuid("id").primaryKey(),
    projectId: text("project_id").notNull(),
    runId: bigint("run_id", { mode: "number" }).notNull(),
    attempt: integer("attempt").notNull(),
    runNumber: integer("run_number").notNull(),
    /** The code host's own id of the Workflow, as its display name may change. */
    workflowId: text("workflow_id").notNull(),
    workflow: text("workflow").notNull(),
    branchGroup: text("branch_group").$type<CiBranchGroup>().notNull(),
    /** The branch's or tag's name. */
    branch: text("branch").notNull(),
    commit: text("commit").notNull(),
    url: text("url").notNull(),
    /** Null when the code host didn't say which jobs failed. */
    jobs: jsonb("jobs").$type<readonly FailedCiJob[]>(),
    /** What came of it: claimed (its Task isn't made whole yet), opened, joined, passed-since or over-limit. */
    outcome: text("outcome").$type<CiFailureOutcome>().notNull(),
    /** The Task it opened or joined; null when it has none. */
    taskId: uuid("task_id"),
    /** Why the Planner reported that it isn't the code's; null when they didn't. */
    notTheCodesReason: text("not_the_codes_reason"),
    /** What the user has to do about it; null with the reason. */
    notTheCodesToDo: text("not_the_codes_to_do"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    unique("ci_failures_project_run_attempt_unique").on(
      table.projectId,
      table.runId,
      table.attempt,
    ),
    index("ci_failures_task_idx").on(table.taskId),
  ],
);

/** How each Workflow stands on a branch group, which decides what its next failure comes to. */
export const ciWorkflowStandings = pgTable(
  "ci_workflow_standings",
  {
    projectId: text("project_id").notNull(),
    workflowId: text("workflow_id").notNull(),
    branchGroup: text("branch_group").$type<CiBranchGroup>().notNull(),
    /** The newest run that passed; all four null when none is known. */
    passedRunNumber: integer("passed_run_number"),
    passedAttempt: integer("passed_attempt"),
    passedCommit: text("passed_commit"),
    passedAt: timestamp("passed_at", { withTimezone: true }),
    /** The newest failed run recorded; both null when none is. */
    failedRunNumber: integer("failed_run_number"),
    failedAttempt: integer("failed_attempt"),
    /** The Tasks made since the last pass, Dropped ones included. */
    tasksSincePass: integer("tasks_since_pass").notNull().default(0),
    /** When the user was told The Office stopped at the limit; null when not since the last pass. */
    limitNotifiedAt: timestamp("limit_notified_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.workflowId, table.branchGroup] })],
);
