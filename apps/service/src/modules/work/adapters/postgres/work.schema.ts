import { sql, type SQL } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { AttachmentKind, CopyOrigin } from "../../domain/attachment.js";
import type { ArchivedBy, Author, ToolRef, UserRef } from "../../domain/author.js";
import type { CheckYourselfReason } from "../../domain/check-yourself.js";
import type { DropReasonKind } from "../../domain/drop-reason.js";
import type { IdeaState } from "../../domain/idea.js";
import type { InitiativeState } from "../../domain/initiative.js";
import type {
  AutoModeAction,
  AutoModeActionDetails,
  EditedField,
  EditedRecordKind,
} from "../../domain/record-edits.js";
import type { EngineStandIn } from "../../domain/stand-ins-at-start.js";
import type { TaskPersonEngine } from "../../domain/work-engine.js";
import type {
  AutoModeStarter,
  RoutineStarter,
  StateChangeCause,
  UserWayBack,
} from "../../domain/state-change.js";
import type {
  Priority,
  ProposedPipeline,
  PublishBranchChoices,
  RoutineRunOfTask,
  TaskHolder,
  TaskKind,
  TaskMadeFor,
  TaskState,
} from "../../domain/task.js";
import type { PullRequestEnd, PullRequestMergeMethod } from "../../domain/task-pull-request.js";
import type { UsageEstimate } from "../../domain/usage-estimate.js";
import { boardOrderOf } from "./board-order.js";
import { searchVectorOf, taskSearchVector } from "./search-vector.js";

// The tables are in one file because Ideas, Initiatives and Tasks name each other.

/**
 * An Author as jsonb keeps it: a user's from before users existed has no `user` until the first
 * user claims it (`WorkEarlierRecords`), and reads as `user: null` (`authorOf`).
 */
export type AuthorRow = Author | { readonly kind: "user"; readonly user?: undefined };

/**
 * A Creator as jsonb keeps it (`toCreatorRow`): an `AuthorRow`, or a Shelf tool's, kept under a
 * user's kind with no user named. The release before knows no tool here and reads it as "the user",
 * so a rollback never crashes on it.
 */
export type CreatorRow =
  | AuthorRow
  | {
      readonly kind: "user";
      readonly user?: undefined;
      readonly tool: ToolRef;
      readonly openedBy: UserRef | null;
    };

/**
 * Who asked for a Start as jsonb keeps it: a `CreatorRow`, Auto mode on its own, or a Routine. The
 * release before knows no Routine here: its `authorOf` passes the row through and `authorWords` names it
 * "the user", so a rollback never crashes on it.
 */
export type StarterRow = CreatorRow | AutoModeStarter | RoutineStarter;

/**
 * A state change's cause as jsonb keeps it: an Author's as `AuthorRow`, a way back's with its step,
 * and a start by the queue kept before who queued it was has no `queuedBy` (`causeOf`).
 */
export type StateChangeCauseRow =
  | Exclude<StateChangeCause, { readonly kind: "user" | "queue" | "tool" }>
  | CreatorRow
  | UserWayBack
  | {
      readonly kind: "queue";
      readonly queuedBy?: StarterRow | null;
      readonly rejoinedAfter?: string;
    };

/** A Task's Move to another Project as jsonb keeps it: its time as an ISO string. */
export interface ProjectMoveRow {
  readonly from: string;
  readonly to: string;
  readonly at: string;
  readonly by: AuthorRow;
}

/** How a Task's pull request ended as jsonb keeps it: its time as an ISO string. */
export interface PullRequestEndRow {
  readonly outcome: PullRequestEnd["outcome"];
  readonly number: number;
  readonly url: string;
  readonly at: string;
  readonly method: PullRequestMergeMethod | null;
  readonly by: AuthorRow | { readonly kind: "code-host"; readonly name: string };
}

/**
 * The Usage estimate a Task had as it last started, in every measure whether ticked or not, as
 * jsonb keeps it: when it started as an ISO string. Kept to measure the estimates' precision.
 */
export interface UsageEstimateAtStartRow extends UsageEstimate {
  readonly startedAt: string;
}

/** A branch's deletion as jsonb keeps it: its time as an ISO string. */
export interface BranchDeletionRow {
  readonly branch: string;
  readonly copies: readonly { readonly kind: "local" | "remote"; readonly name: string }[];
  readonly by: AuthorRow | { readonly kind: "office" };
  readonly at: string;
}

export const ideas = pgTable("ideas", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  notes: text("notes").notNull(),
  /** Null for an Idea captured Office-wide. */
  projectId: text("project_id"),
  state: text("state").$type<IdeaState>().notNull(),
  taskId: uuid("task_id").references((): AnyPgColumn => tasks.id),
  initiativeId: uuid("initiative_id").references((): AnyPgColumn => initiatives.id),
  /** The Task it was found while working on; null for none. */
  foundWhileWorkingOnTaskId: uuid("found_while_working_on_task_id").references(
    (): AnyPgColumn => tasks.id,
  ),
  capturedBy: jsonb("captured_by").$type<CreatorRow>().notNull(),
  capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(),
  droppedAt: timestamp("dropped_at", { withTimezone: true }),
});

/** An Initiative's Pipeline in one Project, as kept in its row; null for None. */
export interface InitiativePipelineRow {
  readonly projectId: string;
  readonly pipelineId: string | null;
}

/** The Initiative's branch in one Project as jsonb keeps it: its time as an ISO string. */
export interface InitiativeBranchRow {
  readonly projectId: string;
  readonly madeAt: string;
  /** Absent while the branch is kept. */
  readonly deletion?: BranchDeletionRow;
}

/** Its Tasks name it; the Projects it spans are theirs. */
export const initiatives = pgTable(
  "initiatives",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    outcome: text("outcome").notNull(),
    state: text("state").$type<InitiativeState>().notNull(),
    /** Null for one created with create_initiative, from no Idea. */
    originIdeaId: uuid("origin_idea_id").references((): AnyPgColumn => ideas.id),
    createdBy: jsonb("created_by").$type<AuthorRow>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    /** Null while it is shaping or active, and for one that ended before this was kept. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Null while it isn't archived. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Null while it isn't archived, and for one archived before who did was kept. */
    archivedBy: jsonb("archived_by").$type<ArchivedBy>(),
    /** Null until it is first restored from the Archive. */
    restoredAt: timestamp("restored_at", { withTimezone: true }),
    /** Null until it is first restored; the user, unnamed, for a Restore from before users. */
    restoredBy: jsonb("restored_by").$type<AuthorRow>(),
    /** Null while it isn't paused. */
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    /**
     * Its latest planning Thread, kept by Conversations; null until it is first planned. No longer
     * read: `initiative_planning_threads` keeps every planning Thread; still written with it, for
     * the release before, which reads it, after a rollback.
     */
    planningThreadId: uuid("planning_thread_id"),
    /**
     * Every planning Thread it opened, oldest first. No longer read; still written, as
     * `planning_thread_id` is.
     */
    planningThreadIds: uuid("planning_thread_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /**
     * Who asked for its latest planning Thread; null until it is first planned. No longer read; still
     * written, as `planning_thread_id` is, as are the two below.
     */
    planningStartedBy: jsonb("planning_started_by").$type<AuthorRow>(),
    planningAutoMode: boolean("planning_auto_mode").notNull().default(false),
    /** Its Auto mode switch, the default for its Tasks (Initiative.autoMode); Off for a new one. */
    autoMode: boolean("auto_mode").notNull().default(false),
    /** Whether its latest planning Thread was opened by Plan with…, waiting for the user. */
    planningWithUser: boolean("planning_with_user").notNull().default(false),
    /**
     * The Initiative's Pipeline in each Project it was given one or None for (Initiative.pipelines);
     * a Project without an entry has None.
     */
    pipelines: jsonb("pipelines")
      .$type<InitiativePipelineRow[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Null while no Project has a Pipeline; unique among those that have one, whatever their state. */
    shortName: text("short_name"),
    /** The Projects its branch was made in, oldest first; kept after a Drop, as the branches are. */
    branches: jsonb("branches")
      .$type<InitiativeBranchRow[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /**
     * The Initiative's engine override (spec 5.4.5), an engine kept by Engine, so no foreign key; null
     * for none.
     */
    engineId: text("engine_id"),
    /**
     * The model the earlier engine and model kept beside `engine_id`: no longer read or written, kept
     * for the release before, and set null by any update that changes `engine_id`.
     */
    model: text("model"),
  },
  (table) => [
    uniqueIndex("initiatives_short_name_unique")
      .on(table.shortName)
      .where(sql`${table.shortName} is not null`),
  ],
);

/**
 * Each planning Thread an Initiative opened, by Plan the Initiative or Plan with…
 * (Initiative.planningThreads): the one opened last is its latest, which nothing else keeps.
 */
export const initiativePlanningThreads = pgTable(
  "initiative_planning_threads",
  {
    /** The Thread, kept by Conversations, so no foreign key. */
    threadId: uuid("thread_id").primaryKey(),
    initiativeId: uuid("initiative_id")
      .notNull()
      .references((): AnyPgColumn => initiatives.id, { onDelete: "cascade" }),
    autoMode: boolean("auto_mode").notNull(),
    /** Opened by Plan with…, waiting for the user's first message. */
    withUser: boolean("with_user").notNull(),
    /** Who asked for it; null for one opened before who asked was kept. */
    openedBy: jsonb("opened_by").$type<AuthorRow>(),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("initiative_planning_threads_initiative").on(table.initiativeId)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey(),
    title: text("title").notNull(),
    projectId: text("project_id").notNull(),
    state: text("state").$type<TaskState>().notNull(),
    priority: text("priority").$type<Priority>().notNull(),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'`),
    /** Sorted by its code units, as the board compares them: `board-order.ts`. */
    order: text("order_key").notNull(),
    description: text("description").notNull().default(""),
    plan: text("plan").notNull(),
    planConfirmed: boolean("plan_confirmed").notNull().default(false),
    filesToChange: text("files_to_change")
      .array()
      .notNull()
      .default(sql`'{}'`),
    /** The Planner's token estimate in the Plan; null when it gave none. */
    estimatedTokens: bigint("estimated_tokens", { mode: "number" }),
    definitionOfDone: text("definition_of_done")
      .array()
      .notNull()
      .default(sql`'{}'`),
    definitionOfDoneConfirmed: boolean("definition_of_done_confirmed").notNull().default(false),
    /** Empty while none is written, and Publish takes the default. */
    commitMessage: text("commit_message").notNull().default(""),
    /** Null until Publish lands the commit message. */
    commitMessagePublishedAt: timestamp("commit_message_published_at", { withTimezone: true }),
    /** Null until the Task's Pipeline is chosen. */
    pipelineId: text("pipeline_id"),
    /** Null while the Planner proposes none. */
    proposedPipeline: jsonb("proposed_pipeline").$type<ProposedPipeline>(),
    /**
     * Whether it was in Auto mode when it moved to Planning (Task.plannedInAutoMode). No longer
     * read; still written, as the release before reads it.
     */
    autoMode: boolean("auto_mode").notNull().default(false),
    /** Its own Auto mode switch (Task.ownAutoMode); null while it follows its Initiative. */
    ownAutoMode: boolean("own_auto_mode"),
    /** The Initiative's planning Thread it is planned in, kept by Conversations; null otherwise. */
    initiativePlanningThreadId: uuid("initiative_planning_thread_id"),
    markedPlanned: boolean("marked_planned").notNull().default(false),
    hasPlanningThread: boolean("has_planning_thread").notNull().default(false),
    /** Null until the Task starts, and for a Pipeline without an Agent Stage. */
    personRole: text("person_role"),
    /** The Stand-in Engines its last Start chose; engines are kept by Engine, so no foreign key. */
    engineStandIns: jsonb("engine_stand_ins")
      .$type<EngineStandIn[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** The Usage estimate as its last Start saved it; null until it first starts. */
    usageEstimateAtStart: jsonb("usage_estimate_at_start").$type<UsageEstimateAtStartRow>(),
    /** The Task's setting for each person, per engine type (spec 5.4.5); an Initiative has none. */
    peopleEngineSettings: jsonb("people_engine_settings")
      .$type<TaskPersonEngine[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /**
     * Set while it is Parked: its row's state stays `paused`, so a release that doesn't know Park
     * reads a Paused Task (`taskStateOf` maps the two to Parked).
     */
    parkedAt: timestamp("parked_at", { withTimezone: true }),
    /** Null unless the fire alarm, its Initiative's Pause or the usage window holds it Paused. */
    pausedBy: text("paused_by").$type<TaskHolder>(),
    /** Null unless the usage window paused it: the window's reset, when it resumes by itself. */
    resumesAt: timestamp("resumes_at", { withTimezone: true }),
    /**
     * Null unless the usage window paused it: the engine whose window did, kept by Engine, so no
     * foreign key; null too for one paused before it was kept, which resumes at its reset.
     */
    usageWindowEngineId: text("usage_window_engine_id"),
    /** Null unless the usage window paused it: when it last did, by The Office's clock. */
    usageWindowPausedAt: timestamp("usage_window_paused_at", { withTimezone: true }),
    /** Null for a Task the user or an Agent made. */
    madeFor: text("made_for").$type<TaskMadeFor>(),
    /** The Task whose pull request's conflicts a Conflict resolution Task resolves; null otherwise. */
    resolvesTaskId: uuid("resolves_task_id"),
    /** The Target branch the user picked, by its plain name; null for the base branch or the Initiative's. */
    targetBranch: text("target_branch"),
    /** The branch a Publish a branch Task publishes; null for any other Task. */
    sourceBranch: text("source_branch"),
    /** A Publish a branch Task's other choices; null for any other Task. */
    publishBranch: jsonb("publish_branch").$type<PublishBranchChoices>(),
    /** What a Routine's Task keeps of the run it was made for; null for any other Task. */
    routineRun: jsonb("routine_run").$type<RoutineRunOfTask>(),
    /**
     * The Experiment it was made from a try of, kept by Experiments, so no foreign key; null for
     * any other Task, and once the Experiment is removed.
     */
    fromExperimentId: uuid("from_experiment_id"),
    /** The Experiment's title and the try's number, kept for good; null for any other Task. */
    fromExperimentTitle: text("from_experiment_title"),
    fromTryNumber: integer("from_try_number"),
    /** The Tasks it waits for, in the order added; a Task is dropped, never deleted, so ids hold. */
    blockedBy: uuid("blocked_by")
      .array()
      .notNull()
      .default(sql`'{}'`),
    originIdeaId: uuid("origin_idea_id").references((): AnyPgColumn => ideas.id),
    initiativeId: uuid("initiative_id").references((): AnyPgColumn => initiatives.id),
    /** Each Move to another Project, oldest first; kept on the row, as it saves with the Task. */
    projectMoves: jsonb("project_moves")
      .$type<ProjectMoveRow[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdBy: jsonb("created_by").$type<CreatorRow>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    /** Null while it isn't archived. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Null while it isn't archived, and for one archived before who did was kept. */
    archivedBy: jsonb("archived_by").$type<ArchivedBy>(),
    /** Null until it is first restored from the Archive. */
    restoredAt: timestamp("restored_at", { withTimezone: true }),
    /** Null until it is first restored; the user, unnamed, for a Restore from before users. */
    restoredBy: jsonb("restored_by").$type<AuthorRow>(),
    /** Null while it hasn't ended, and for one whose end was never recorded. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Null while its pull request hasn't ended, or is open again. */
    pullRequestEnd: jsonb("pull_request_end").$type<PullRequestEndRow>(),
    /** Null while The Office deleted none of its branch. */
    branchDeletion: jsonb("branch_deletion").$type<BranchDeletionRow>(),
    /** Feature, Bug or Chore; a row from before Kinds is a Feature, or a Chore when The Office made it. */
    kind: text("kind").$type<TaskKind>().notNull().default("feature"),
    /** Null unless it was Dropped with a reason. */
    dropReason: text("drop_reason").$type<DropReasonKind>(),
    /** The words of an Other drop reason; null for any other. */
    dropReasonText: text("drop_reason_text"),
    /** The Task a Duplicate drop reason names; null for any other. */
    duplicateOfTaskId: uuid("duplicate_of_task_id").references((): AnyPgColumn => tasks.id),
    /** The Task whose work caused this Bug; null for none. */
    causedByTaskId: uuid("caused_by_task_id").references((): AnyPgColumn => tasks.id),
    /** Free text; null for none. */
    foundInVersion: text("found_in_version"),
    /** The Task it was found while working on; null for none. */
    foundWhileWorkingOnTaskId: uuid("found_while_working_on_task_id").references(
      (): AnyPgColumn => tasks.id,
    ),
    /**
     * Whether The Office created it by itself; `created_by` still names an Author, which the
     * previous release reads.
     */
    createdByTheOffice: boolean("created_by_the_office").notNull().default(false),
    /**
     * The Task's engine override (spec 5.4.5), an engine kept by Engine, so no foreign key; null
     * for none.
     */
    engineId: text("engine_id"),
    /**
     * The model the earlier engine and model kept beside `engine_id`: no longer read or written, kept
     * for the release before, and set null by any update that changes `engine_id`.
     */
    model: text("model"),
  },
  (table) => [
    uniqueIndex("tasks_order_key").on(table.order),
    // The board's read, the Tasks not archived in its order, reads this in order with no sort.
    index("tasks_board_order")
      .on(...boardOrderOf(table))
      .where(sql`${table.archivedAt} IS NULL`),
    index("tasks_search").using("gin", taskSearchVector(table)),
    index("tasks_initiative").on(table.initiativeId),
    index("tasks_kind_idx").on(table.kind),
    index("tasks_caused_by_idx")
      .on(table.causedByTaskId)
      .where(sql`${table.causedByTaskId} IS NOT NULL`),
    index("tasks_from_experiment_idx")
      .on(table.fromExperimentId)
      .where(sql`${table.fromExperimentId} IS NOT NULL`),
    // A Project has one open Onboard Task at most: Onboard again makes another once it ended.
    uniqueIndex("tasks_open_onboard_task_per_project")
      .on(table.projectId)
      .where(sql`${table.madeFor} = 'onboard' AND ${table.state} NOT IN ('done', 'dropped')`),
    // And one open "Set up the run environment" Task, which asking again answers.
    uniqueIndex("tasks_open_run_environment_set_up_per_project")
      .on(table.projectId)
      .where(
        sql`${table.madeFor} = 'run-environment-setup' AND ${table.state} NOT IN ('done', 'dropped')`,
      ),
    // And one open "Set up test targets" Task, the same way.
    uniqueIndex("tasks_open_test_targets_set_up_per_project")
      .on(table.projectId)
      .where(
        sql`${table.madeFor} = 'test-targets-setup' AND ${table.state} NOT IN ('done', 'dropped')`,
      ),
    // And one unfinished Publishing Task per Initiative there, which two done checks racing meet.
    uniqueIndex("tasks_open_publishing_task_per_project")
      .on(table.initiativeId, table.projectId)
      .where(sql`${table.madeFor} = 'publishing' AND ${table.state} NOT IN ('done', 'dropped')`),
    // And one open Conflict resolution Task per Task whose pull request it resolves.
    uniqueIndex("tasks_open_conflict_resolution_per_task")
      .on(table.resolvesTaskId)
      .where(
        sql`${table.madeFor} = 'resolve-conflicts' AND ${table.state} NOT IN ('done', 'dropped')`,
      ),
    // And one open Publish a branch Task per source branch of a Project.
    uniqueIndex("tasks_open_publish_branch_per_source")
      .on(table.projectId, table.sourceBranch)
      .where(
        sql`${table.madeFor} = 'publish-branch' AND ${table.state} NOT IN ('done', 'dropped')`,
      ),
  ],
);

/**
 * A Done Task's Check yourself list (spec §2.1.3), saved with its move to Done: the statements'
 * words are copied, so the list stands by itself.
 */
export const checkYourselfStatements = pgTable(
  "check_yourself_statements",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    /** The statement's number in the Definition of Done, from 1, which orders the list. */
    number: integer("number").notNull(),
    statement: text("statement").notNull(),
    reason: text("reason").$type<CheckYourselfReason>().notNull(),
    why: text("why"),
    tickedAt: timestamp("ticked_at", { withTimezone: true }),
    tickedBy: jsonb("ticked_by").$type<UserRef>(),
    bugTaskId: uuid("bug_task_id").references(() => tasks.id),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.number] })],
);

/**
 * A Task's moves between states, each saved with the Task's change, for its record. A Task kept
 * from before these were has no row for its creation (`from_state` null).
 */
export const taskStateChanges = pgTable(
  "task_state_changes",
  {
    /** In the order they were saved: one Task's changes are saved one at a time, its row held. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    fromState: text("from_state").$type<TaskState>(),
    toState: text("to_state").$type<TaskState>().notNull(),
    /**
     * Whether the move was from or to Parked: the state columns keep `paused` for it, so a release
     * that doesn't know Park reads a Paused Task's record (`changedStateOf` maps the two to Parked).
     */
    fromParked: boolean("from_parked").notNull().default(false),
    toParked: boolean("to_parked").notNull().default(false),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    changedBy: jsonb("changed_by").$type<StateChangeCauseRow>().notNull(),
  },
  (table) => [
    index("task_state_changes_task").on(table.taskId),
    // Days reads the Tasks that moved to a state in a day.
    index("task_state_changes_to_state_at").on(table.toState, table.changedAt),
  ],
);

/**
 * The edits of a Task's, an Idea's or an Initiative's fields, each saved with the change that made
 * it, for their History: which field, when and by whom, never the old or new value. No foreign key,
 * as the record is in one of three tables.
 */
export const recordEdits = pgTable(
  "record_edits",
  {
    /** In the order they were saved: one record's edits are saved one at a time, its row held. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    recordKind: text("record_kind").$type<EditedRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    field: text("field").$type<EditedField>().notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }).notNull(),
    editedBy: jsonb("edited_by").$type<StateChangeCauseRow>().notNull(),
  },
  (table) => [index("record_edits_record").on(table.recordKind, table.recordId)],
);

/**
 * The edits of the fields the release before doesn't know (`LATER_FIELDS`), kept as `record_edits`
 * keeps the others; a table of its own, so that release still reads `record_edits`.
 */
export const laterRecordEdits = pgTable(
  "later_record_edits",
  {
    /** In the order they were saved. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    recordKind: text("record_kind").$type<EditedRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    field: text("field").$type<EditedField>().notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }).notNull(),
    editedBy: jsonb("edited_by").$type<StateChangeCauseRow>().notNull(),
  },
  (table) => [index("later_record_edits_record").on(table.recordKind, table.recordId)],
);

/**
 * The Attachments removed from a Task, an Idea or an Initiative, kept for its History with the
 * name they had; a table of its own, so the release before still reads `record_edits`. The record
 * is in one of three tables, as `record_edits`' is.
 */
export const attachmentRemovals = pgTable(
  "attachment_removals",
  {
    /** In the order they were saved. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    recordKind: text("record_kind").$type<EditedRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    attachmentName: text("attachment_name").notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }).notNull(),
    removedBy: jsonb("removed_by").$type<StateChangeCauseRow>().notNull(),
  },
  (table) => [index("attachment_removals_record").on(table.recordKind, table.recordId)],
);

/**
 * The changes of a Task's or an Initiative's Auto mode switch, kept for its History with who made
 * them; a table of its own, so the release before still reads `record_edits`. The record is in
 * one of two tables, as `record_edits`' is. A null value is a Task following its Initiative.
 */
export const autoModeChanges = pgTable(
  "auto_mode_changes",
  {
    /** In the order they were saved. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    recordKind: text("record_kind").$type<EditedRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    autoMode: boolean("auto_mode"),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    changedBy: jsonb("changed_by").$type<StateChangeCauseRow>().notNull(),
  },
  (table) => [index("auto_mode_changes_record").on(table.recordKind, table.recordId)],
);

/**
 * What Auto mode did on a Task, kept for its History as made by Auto mode (spec §2.3.4): one row per
 * action, with what it did in `details`. Generic, so later Auto mode actions use the same table.
 */
export const autoModeActions = pgTable(
  "auto_mode_actions",
  {
    /** In the order they were kept. */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    action: text("action").$type<AutoModeAction["action"]>().notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    details: jsonb("details").$type<AutoModeActionDetails>().notNull(),
  },
  (table) => [index("auto_mode_actions_task").on(table.taskId)],
);

/**
 * Each Attachment belongs to one Idea, Initiative or Task; a link has a URL, a file a media type
 * and size.
 */
export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey(),
    ideaId: uuid("idea_id").references(() => ideas.id),
    initiativeId: uuid("initiative_id").references(() => initiatives.id),
    taskId: uuid("task_id").references(() => tasks.id),
    /** An image sent in a message of a Thread on no Task or Initiative; threads are Conversations'. */
    threadId: uuid("thread_id"),
    kind: text("kind").$type<AttachmentKind>().notNull(),
    name: text("name").notNull(),
    url: text("url"),
    mediaType: text("media_type"),
    size: integer("size"),
    /**
     * Whether a file is a text file; null for a link, and for a file attached before The Office
     * judged it, until the start judges it (`AttachmentService.judgeFilesAttachedBefore`).
     */
    text: boolean("text"),
    /** Relative to the Task's worktree; null for a link, the user's uploads and older files. */
    sourcePath: text("source_path"),
    /** An Attach a copy's Files space and path then (spec §2.1.2, "Attach a copy"); null otherwise. */
    copiedFrom: jsonb("copied_from").$type<CopyOrigin>(),
    addedBy: jsonb("added_by").$type<AuthorRow>().notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("attachments_idea").on(table.ideaId),
    index("attachments_initiative").on(table.initiativeId),
    index("attachments_task").on(table.taskId),
    index("attachments_thread").on(table.threadId),
    check(
      "attachments_one_owner",
      sql`num_nonnulls(${table.ideaId}, ${table.initiativeId}, ${table.taskId}, ${table.threadId}) = 1`,
    ),
    check(
      "attachments_link_or_file",
      sql`case when ${table.kind} = 'link'
        then ${table.url} is not null and num_nulls(${table.mediaType}, ${table.size}) = 2
        else ${table.url} is null and num_nonnulls(${table.mediaType}, ${table.size}) = 2 end`,
    ),
  ],
);

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

/**
 * A document Attachment's text, read when it is added, for the search. Kept apart from
 * `attachments`, so listing Attachments never reads it, and keyed by the Attachment alone, so
 * it stays when the Attachment moves to another owner.
 */
export const attachmentTexts = pgTable("attachment_texts", {
  attachmentId: uuid("attachment_id")
    .primaryKey()
    .references(() => attachments.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  /** Parsed once as it is stored: a document's text is long, unlike any other searched field. */
  searchVector: tsvector("search_vector")
    .notNull()
    .generatedAlwaysAs((): SQL => searchVectorOf(attachmentTexts.text)),
});
