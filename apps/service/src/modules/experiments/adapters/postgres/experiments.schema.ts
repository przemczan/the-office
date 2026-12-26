import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  BetterScore,
  ExperimentCheck,
  ExperimentSetup,
  ExperimentState,
  SetUpBy,
} from "../../domain/experiment.js";

/** Each Experiment (spec §2.21). Its Project, Role and engine are other modules' records, by id alone. */
export const experiments = pgTable(
  "experiments",
  {
    id: uuid("id").primaryKey(),
    projectId: text("project_id").notNull(),
    state: text("state").$type<ExperimentState>().notNull(),
    setUpBy: jsonb("set_up_by").$type<SetUpBy>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    title: text("title").notNull(),
    goal: text("goal").notNull(),
    scoreCommand: text("score_command"),
    commandsBefore: jsonb("commands_before").$type<readonly string[]>().notNull(),
    scoreLabel: text("score_label").notNull(),
    better: text("better").$type<BetterScore>().notNull(),
    runsPerTry: integer("runs_per_try").notNull(),
    timeLimitMinutes: integer("time_limit_minutes").notNull(),
    smallestImprovement: doublePrecision("smallest_improvement").notNull(),
    checks: jsonb("checks").$type<readonly ExperimentCheck[]>().notNull(),
    filesThatMayChange: jsonb("files_that_may_change").$type<readonly string[]>().notNull(),
    lockedFiles: jsonb("locked_files").$type<readonly string[]>().notNull(),
    /** The budget; null for no limit in tries, or in tokens. */
    tries: integer("tries"),
    tokens: doublePrecision("tokens"),
    /** Null while it never ends so. */
    endAfterNothingBetter: integer("end_after_nothing_better"),
    roleKey: text("role_key"),
    /** Null for the person's own in the Project. */
    engineId: text("engine_id"),
    usageCap: jsonb("usage_cap").$type<ExperimentSetup["usageCap"]>().notNull(),
  },
  (table) => [index("experiments_project").on(table.projectId)],
);

/**
 * Each final check (spec §2.21, "How it stays hidden"), apart from its Experiment, so that
 * `query_database` leaves the whole table out.
 */
export const experimentFinalChecks = pgTable("experiment_final_checks", {
  experimentId: uuid("experiment_id")
    .primaryKey()
    .references(() => experiments.id, { onDelete: "cascade" }),
  commandLine: text("command_line").notNull(),
  better: text("better").$type<BetterScore>().notNull(),
  label: text("label").notNull(),
  timeLimitMinutes: integer("time_limit_minutes").notNull(),
  dataFolder: text("data_folder"),
});
