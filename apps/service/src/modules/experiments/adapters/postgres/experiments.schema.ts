import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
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
import type { HeldFor } from "../../domain/experiment-hold.js";
import type { StartFailure } from "../../domain/experiment-start.js";
import type { TryState } from "../../domain/experiment-try.js";
import type { FinalCheckRun } from "../../domain/final-check-run.js";
import type { Measured, Reading, ScoringPlan, ScoringStep } from "../../domain/scoring.js";
import type { ExperimentResult, TryResult } from "../../domain/tries-end.js";
import type { TryCheck } from "../../domain/try-judgement.js";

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
    /** Its last start; both null while it was never started, or was stopped before a try. */
    startedAt: timestamp("started_at", { withTimezone: true }),
    startPlan: jsonb("start_plan").$type<ScoringPlan>(),
    startCommit: text("start_commit"),
    startScoredAt: timestamp("start_scored_at", { withTimezone: true }),
    startFailure: jsonb("start_failure").$type<StartFailure>(),
    /** How far its tries are; its Thread is Conversations' record, by id alone. */
    threadId: uuid("thread_id"),
    varying: boolean("varying").notNull().default(false),
    spread: doublePrecision("spread"),
    stopAfterTry: boolean("stop_after_try").notNull().default(false),
    tokensSpent: doublePrecision("tokens_spent").notNull().default(0),
    sessionFull: boolean("session_full").notNull().default(false),
    heldReason: text("held_reason"),
    heldUntil: timestamp("held_until", { withTimezone: true }),
    heldFor: text("held_for").$type<HeldFor>(),
    gaveWay: integer("gave_way").notNull().default(0),
    capLiftedUntil: timestamp("cap_lifted_until", { withTimezone: true }),
    endWords: text("end_words"),
    result: text("result").$type<ExperimentResult>(),
    endReason: text("end_reason"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [index("experiments_project").on(table.projectId)],
);

/** Each try (spec §2.21, "A try"), numbered from 1 in its Experiment. */
export const experimentTries = pgTable(
  "experiment_tries",
  {
    experimentId: uuid("experiment_id")
      .notNull()
      .references(() => experiments.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    state: text("state").$type<TryState>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    parent: text("parent").notNull(),
    commit: text("commit"),
    change: text("change").notNull(),
    reason: text("reason").notNull(),
    sentBack: boolean("sent_back").notNull(),
    restarts: integer("restarts").notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    result: text("result").$type<TryResult>(),
    why: text("why"),
    score: jsonb("score").$type<Measured>(),
    best: jsonb("best").$type<Measured>(),
    standing: doublePrecision("standing"),
    checks: jsonb("checks").$type<readonly TryCheck[]>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.experimentId, table.number] })],
);

/**
 * Each command run of a scoring (spec §2.21, "The score command"): of an Experiment's start, or of a
 * try with the best beside it. The final check's never is here.
 */
export const experimentScores = pgTable(
  "experiment_scores",
  {
    id: uuid("id").primaryKey(),
    experimentId: uuid("experiment_id")
      .notNull()
      .references(() => experiments.id, { onDelete: "cascade" }),
    /** The number of the try it was run for; null for the start's. */
    tryNumber: integer("try_number"),
    /** Whether it scored the best beside that try. */
    ofBest: boolean("of_best").notNull().default(false),
    /** Its place among the runs of the start, or of the try, from 0. */
    position: integer("position").notNull(),
    step: jsonb("step").$type<ScoringStep>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    /** Null while it goes on. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    exitCode: integer("exit_code"),
    readings: jsonb("readings").$type<readonly Reading[]>().notNull().default([]),
    failed: boolean("failed").notNull().default(false),
    /** The end of what it printed, the Project's secrets masked. */
    output: text("output").notNull().default(""),
  },
  (table) => [index("experiment_scores_experiment").on(table.experimentId, table.position)],
);

/** A run as JSON holds it, its times as text. */
export type KeptFinalCheckRun = Omit<FinalCheckRun, "startedAt" | "endedAt"> & {
  readonly startedAt: string | null;
  readonly endedAt: string | null;
};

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
  /** What came of it: as the Experiment started, and once its tries had ended. */
  atStart: jsonb("at_start").$type<KeptFinalCheckRun>(),
  atEnd: jsonb("at_end").$type<readonly KeptFinalCheckRun[]>(),
  /** When a user asked for it on an ended Experiment; null once it is over. */
  askedAt: timestamp("asked_at", { withTimezone: true }),
});
