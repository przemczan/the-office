import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { AccessGiven } from "../../domain/access-given.js";
import type { RequestOutcome } from "../../domain/shelf-tool-events.js";
import type {
  ChangedFields,
  ChangedRecord,
  WorkChangeKind,
  WorkChangeState,
} from "../../domain/tool-work-change.js";
import type { Declaration } from "../../domain/declaration.js";
import type { CopyBefore } from "../../domain/saved-data.js";
import type {
  BackgroundStopReason,
  ShelfToolAuthor,
  UserMention,
} from "../../domain/shelf-tool.js";
import type {
  BackgroundError,
  BackgroundRunState,
  FileCounts,
  InstalledAppCount,
  ReadCounts,
  RepositoryCount,
  RequestCount,
  RunEvent,
} from "../../domain/background-run.js";
import type { ToolInstalledApps } from "../../domain/row-installed-apps.js";
import type { ToolPeople } from "../../domain/row-people.js";
import type { TokenSource } from "../../domain/tool-tokens.js";
import type { ToolQuestionOutcome, ToolQuestionState } from "../../domain/tool-question.js";
import type { FolderLanding, FolderMoveState } from "../../domain/tool-folder.js";
import type { AllowedSites } from "../../domain/named-sites.js";
import type { AccessKey, ToolAccess } from "../../domain/tool-access.js";
import type { ToolCallRefusalCode } from "../../domain/tool-call.js";
import type { CreateContent, CreatedRecord, CreateState } from "../../domain/tool-create.js";
import type { ToolEventKind } from "../../domain/tool-event.js";
import type { NotificationOpens } from "../../domain/tool-notification.js";
import type { ToolSchedule } from "../../domain/tool-schedule.js";
import type { SecretCount } from "../../domain/tool-secret.js";
import type { OneChoice, StoredRowProjects } from "./previous-release-projects.js";
import type { StoredBackground, StoredWaitReason } from "./previous-release-versions.js";

/** A version saved before a field was added to the declaration has none of it. */
export type StoredDeclaration = Pick<Declaration, "format" | "page"> &
  Partial<Omit<Declaration, "background">> & {
    readonly background?: StoredBackground | null;
  };

/** Who gave each row, with when as its JSON keeps it. */
export type StoredAccessGivers = Readonly<
  Partial<Record<AccessKey, { readonly by: ShelfToolAuthor; readonly at: string }>>
>;
/** The same for each site. */
export type StoredSiteGivers = Readonly<Record<string, StoredAccessGivers[AccessKey]>>;

/**
 * What is left to do of a request in the record: Work is making it, or it ended and the tool that
 * asked it in the background isn't told yet.
 */
export type UnsettledRequest = "being-made" | "untold";

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

/** The tools of the Tool shelf (spec §2.19), one removed kept until it is deleted for good. */
export const shelfTools = pgTable(
  "shelf_tools",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    whatItDoes: text("what_it_does").notNull(),
    icon: text("icon").notNull(),
    colour: text("colour").notNull(),
    /** The key of the example it was made from. */
    example: text("example"),
    versionInUse: integer("version_in_use"),
    waitingVersion: integer("waiting_version"),
    lastVersion: integer("last_version").notNull(),
    access: jsonb("access").$type<ToolAccess>().notNull().default({}),
    /** For the release before alone, by `previous-release-projects.ts`. */
    projects: jsonb("projects").$type<NonNullable<OneChoice>>(),
    /** What is picked for each row; null for a tool the release before saved last. */
    rowProjects: jsonb("row_projects").$type<StoredRowProjects>(),
    /** The Installed apps picked for each row that takes them. */
    installedApps: jsonb("installed_apps").$type<ToolInstalledApps>().notNull().default({}),
    /** The people picked for each row that takes them, by the keys of their Roles. */
    people: jsonb("people").$type<ToolPeople>().notNull().default({}),
    /** Who gave each row; a row the release before gave has none. */
    accessGivers: jsonb("access_givers").$type<StoredAccessGivers>().notNull().default({}),
    /** Who gave each site it may reach. */
    siteGivers: jsonb("site_givers").$type<StoredSiteGivers>().notNull().default({}),
    /** The tokens it may use on an office day; null while no user set any. */
    tokenLimit: integer("token_limit"),
    /** The last office day the user was told it had used its limit. */
    limitToldOn: text("limit_told_on"),
    /** The sites it may reach; null for the whole internet. */
    sites: jsonb("sites").$type<NonNullable<AllowedSites>>(),
    dataFormat: integer("data_format").notNull().default(1),
    /** Counts every change of the saved data; a value keeps the count of its last change. */
    dataRevision: integer("data_revision").notNull().default(0),
    dataChangedAt: timestamp("data_changed_at", { withTimezone: true }),
    switchedOffBy: jsonb("switched_off_by").$type<ShelfToolAuthor>(),
    switchedOffAt: timestamp("switched_off_at", { withTimezone: true }),
    removedBy: jsonb("removed_by").$type<ShelfToolAuthor>(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    backgroundStoppedWhy: text("background_stopped_why").$type<BackgroundStopReason>(),
    backgroundStoppedAt: timestamp("background_stopped_at", { withTimezone: true }),
    backgroundResumedAt: timestamp("background_resumed_at", { withTimezone: true }),
    /** The times it runs at; null until a user first allowed it to. */
    schedule: jsonb("schedule").$type<ToolSchedule>(),
    /** Null while it doesn't run on a schedule. */
    scheduleNextDueAt: timestamp("schedule_next_due_at", { withTimezone: true }),
    /** Counted since the last background run started, which takes them into its row. */
    eventsDropped: integer("events_dropped").notNull().default(0),
    eventsLeftOut: integer("events_left_out").notNull().default(0),
  },
  (table) => [
    index("shelf_tools_removed_at")
      .on(table.removedAt)
      .where(sql`${table.removedAt} is not null`),
    index("shelf_tools_schedule_next_due_at")
      .on(table.scheduleNextDueAt)
      .where(sql`${table.scheduleNextDueAt} is not null`),
  ],
);

export const shelfToolVersions = pgTable(
  "shelf_tool_versions",
  {
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    changed: text("changed").notNull(),
    filesChanged: integer("files_changed").notNull(),
    author: jsonb("author").$type<ShelfToolAuthor>().notNull(),
    threadId: uuid("thread_id"),
    madeAt: timestamp("made_at", { withTimezone: true }).notNull(),
    madeFrom: integer("made_from"),
    declaration: jsonb("declaration").$type<StoredDeclaration>().notNull(),
    waitsFor: jsonb("waits_for").$type<readonly StoredWaitReason[]>().notNull().default([]),
    /** Who allowed it on its review; null when nobody did, or did before it was kept. */
    allowedBy: jsonb("allowed_by").$type<ShelfToolAuthor>(),
    allowedAt: timestamp("allowed_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.toolId, table.number] })],
);

/** The access given in the tools' records, and by whom (spec §2.19, "The record"). */
export const shelfToolAccessGiven = pgTable(
  "shelf_tool_access_given",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    by: jsonb("by").$type<ShelfToolAuthor>().notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    version: integer("version").notNull(),
    allowedVersion: boolean("allowed_version").notNull(),
    rows: jsonb("rows").$type<AccessGiven["rows"]>().notNull(),
    sites: jsonb("sites").$type<AccessGiven["sites"]>().notNull(),
  },
  (table) => [index("shelf_tool_access_given_tool").on(table.toolId, table.at, table.id)],
);

/** Each file's bytes, kept once however many versions hold it, by their SHA-256. */
export const shelfToolFileContents = pgTable("shelf_tool_file_contents", {
  hash: text("hash").primaryKey(),
  content: bytea("content").notNull(),
});

export const shelfToolFiles = pgTable(
  "shelf_tool_files",
  {
    toolId: uuid("tool_id").notNull(),
    version: integer("version").notNull(),
    path: text("path").notNull(),
    /** Where The Office fetched it from; null for a file an Agent wrote. */
    fetchedFrom: text("fetched_from"),
    hash: text("hash")
      .notNull()
      .references(() => shelfToolFileContents.hash),
    bytes: integer("bytes").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.toolId, table.version, table.path] }),
    foreignKey({
      name: "shelf_tool_files_version",
      columns: [table.toolId, table.version],
      foreignColumns: [shelfToolVersions.toolId, shelfToolVersions.number],
    }).onDelete("cascade"),
    index("shelf_tool_files_hash").on(table.hash),
  ],
);

/** A tool's saved values, each as its JSON; `query_database` never reads them (spec §2.19). */
export const shelfToolValues = pgTable(
  "shelf_tool_values",
  {
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    json: text("json").notNull(),
    bytes: integer("bytes").notNull(),
    revision: integer("revision").notNull(),
  },
  (table) => [primaryKey({ columns: [table.toolId, table.name] })],
);

/**
 * The secrets users typed for tools (spec §2.19.1, "Secrets"), each with where and as what it was
 * typed for. Only a request on its way reads a value, and `query_database` never does.
 */
export const shelfToolSecrets = pgTable(
  "shelf_tool_secrets",
  {
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    site: text("site").notNull(),
    header: text("header").notNull(),
    before: text("before").notNull(),
    value: text("value").notNull(),
    setBy: jsonb("set_by").$type<UserMention>().notNull(),
    setAt: timestamp("set_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.toolId, table.name] })],
);

export const shelfToolDataCopies = pgTable(
  "shelf_tool_data_copies",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    before: jsonb("before").$type<CopyBefore>().notNull(),
    takenAt: timestamp("taken_at", { withTimezone: true }).notNull(),
    dataFormat: integer("data_format").notNull(),
  },
  (table) => [
    index("shelf_tool_data_copies_tool").on(table.toolId, table.takenAt),
    index("shelf_tool_data_copies_taken_at").on(table.takenAt),
  ],
);

export const shelfToolCopyValues = pgTable(
  "shelf_tool_copy_values",
  {
    copyId: uuid("copy_id")
      .notNull()
      .references(() => shelfToolDataCopies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    json: text("json").notNull(),
    bytes: integer("bytes").notNull(),
  },
  (table) => [primaryKey({ columns: [table.copyId, table.name] })],
);

/** What a tool asked The Office to create, each with how it ended (spec §2.19, "The record"). */
export const shelfToolCreates = pgTable(
  "shelf_tool_creates",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    /** Null for one made in the background. */
    openedBy: jsonb("opened_by").$type<UserMention>(),
    causes: jsonb("causes").$type<readonly string[]>().notNull().default([]),
    record: text("record").$type<CreatedRecord>().notNull(),
    title: text("title").notNull(),
    /** What to make, while the user is asked; null once answered, and for one never asked. */
    content: jsonb("content").$type<CreateContent>(),
    state: text("state").$type<CreateState>().notNull(),
    recordId: uuid("record_id"),
    /** The last time, for one refused more than once. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    times: integer("times").notNull().default(1),
    answeredBy: jsonb("answered_by").$type<UserMention>(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    refusalCode: text("refusal_code").$type<ToolCallRefusalCode>(),
    refusal: text("refusal"),
    unsettled: text("unsettled").$type<UnsettledRequest>(),
  },
  (table) => [
    index("shelf_tool_creates_tool").on(table.toolId, table.at, table.id),
    index("shelf_tool_creates_record").on(table.recordId),
  ],
);

/** What tools asked to change, drop and start, each with how it ended (spec §2.19.1, "Changing work"). */
export const shelfToolWorkChanges = pgTable(
  "shelf_tool_work_changes",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    /** Null for one made in the background. */
    openedBy: jsonb("opened_by").$type<UserMention>(),
    causes: jsonb("causes").$type<readonly string[]>().notNull().default([]),
    record: text("record").$type<WorkChangeKind>().notNull(),
    of: text("of").$type<ChangedRecord>().notNull(),
    /** Whatever id the tool gave, for one refused. */
    recordId: text("record_id").notNull(),
    title: text("title"),
    projectId: text("project_id"),
    /** The fields before and after, kept for the record; null for one refused at once. */
    change: jsonb("change").$type<ChangedFields>(),
    state: text("state").$type<WorkChangeState>().notNull(),
    /** The last time, for one refused more than once. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    times: integer("times").notNull().default(1),
    answeredBy: jsonb("answered_by").$type<UserMention>(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    refusalCode: text("refusal_code").$type<ToolCallRefusalCode>(),
    refusal: text("refusal"),
    unsettled: text("unsettled").$type<UnsettledRequest>(),
  },
  (table) => [index("shelf_tool_work_changes_tool").on(table.toolId, table.at, table.id)],
);

/** The questions tools put to people (spec §2.19.1, "Asking a person"). */
export const shelfToolQuestions = pgTable(
  "shelf_tool_questions",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    /** Null for one asked in the background. */
    openedBy: jsonb("opened_by").$type<UserMention>(),
    causes: jsonb("causes").$type<readonly string[]>().notNull().default([]),
    roleKey: text("role_key").notNull(),
    /** Their name as the tool asked. */
    personName: text("person_name").notNull(),
    question: text("question").notNull(),
    /** Kept while the user is asked; null once they answered, and for one never asked first. */
    material: text("material"),
    state: text("state").$type<ToolQuestionState>().notNull(),
    /** Chosen before the Thread opens; null once it is deleted, and for one that opened none. */
    threadId: uuid("thread_id"),
    /** The last time, for one refused more than once. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    times: integer("times").notNull().default(1),
    /** Who allowed or declined it. */
    allowedBy: jsonb("allowed_by").$type<UserMention>(),
    allowedAt: timestamp("allowed_at", { withTimezone: true }),
    refusalCode: text("refusal_code").$type<ToolCallRefusalCode>(),
    refusal: text("refusal"),
    /** How it ended, from then until the tool is told; under the fire alarm that waits. */
    untoldOutcome: text("untold_outcome").$type<ToolQuestionOutcome>(),
    untoldAnswer: text("untold_answer"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [index("shelf_tool_questions_tool").on(table.toolId, table.at, table.id)],
);

/** The Tasks tools started, and people in Threads tools started, whose Stages count toward the tool's day. */
export const shelfToolStartedTasks = pgTable(
  "shelf_tool_started_tasks",
  {
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    /** Null for one the tool started itself. */
    questionId: uuid("question_id"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    /** While it waits in the queue: taken out, it was never started. */
    queued: boolean("queued").notNull(),
    /** Since when it counts no more; null while it does. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.toolId, table.taskId] }),
    index("shelf_tool_started_tasks_task").on(table.taskId),
  ],
);

/** What each tool used on an office day, by the question or the Task that used it. */
export const shelfToolDayUse = pgTable(
  "shelf_tool_day_use",
  {
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    /** The office day, `YYYY-MM-DD`. */
    day: text("day").notNull(),
    source: text("source").$type<TokenSource["kind"]>().notNull(),
    sourceId: uuid("source_id").notNull(),
    /** Tokens; below 0 when a turn's own count lands lower than was counted the day before. */
    used: bigint("used", { mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.toolId, table.day, table.sourceId] }),
    index("shelf_tool_day_use_source").on(table.sourceId),
  ],
);

/** The last count of each Thread that counts toward a tool's day. */
export const shelfToolThreadCounts = pgTable(
  "shelf_tool_thread_counts",
  {
    threadId: uuid("thread_id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    source: text("source").$type<TokenSource["kind"]>().notNull(),
    sourceId: uuid("source_id").notNull(),
    /** The tokens of its ended turns, by which a count that comes late is told. */
    endedTurns: bigint("ended_turns", { mode: "number" }).notNull(),
    soFar: bigint("so_far", { mode: "number" }).notNull(),
  },
  (table) => [index("shelf_tool_thread_counts_source").on(table.sourceId)],
);

/** The sites open tools were refused as they didn't name them (spec §2.19.1, "Checking a request"). */
export const shelfToolRefusedSites = pgTable(
  "shelf_tool_refused_sites",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    site: text("site").notNull(),
    version: integer("version").notNull(),
    openedBy: jsonb("opened_by").$type<UserMention>().notNull(),
    /** The last time. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    times: integer("times").notNull().default(1),
  },
  (table) => [index("shelf_tool_refused_sites_tool").on(table.toolId, table.at, table.id)],
);

/** The requests of open tools that went out with a secret (spec §2.19, "The record"). */
export const shelfToolSecretUses = pgTable(
  "shelf_tool_secret_uses",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    site: text("site").notNull(),
    version: integer("version").notNull(),
    openedBy: jsonb("opened_by").$type<UserMention>().notNull(),
    /** The last time. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    times: integer("times").notNull().default(1),
  },
  (table) => [index("shelf_tool_secret_uses_tool").on(table.toolId, table.at, table.id)],
);

/** The background runs in the tools' records (spec §2.19, "Runs"). */
export const shelfToolRuns = pgTable(
  "shelf_tool_runs",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    state: text("state").$type<BackgroundRunState>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** All it was given, in order, kept after the waiting ones are gone. */
    events: jsonb("events").$type<readonly RunEvent[]>().notNull(),
    error: jsonb("error").$type<BackgroundError>(),
    log: jsonb("log").$type<readonly string[]>().notNull().default([]),
    logLines: integer("log_lines").notNull().default(0),
    logLinesLeftOut: integer("log_lines_left_out").notNull().default(0),
    reads: jsonb("reads").$type<ReadCounts>().notNull().default({}),
    repositories: jsonb("repositories").$type<readonly RepositoryCount[]>().notNull().default([]),
    installedApps: jsonb("installed_apps")
      .$type<readonly InstalledAppCount[]>()
      .notNull()
      .default([]),
    requests: jsonb("requests").$type<readonly RequestCount[]>().notNull().default([]),
    secrets: jsonb("secrets").$type<readonly SecretCount[]>().notNull().default([]),
    files: jsonb("files")
      .$type<FileCounts>()
      .notNull()
      .default({ written: 0, moved: 0, deleted: 0 }),
    eventsSkipped: integer("events_skipped").notNull().default(0),
    eventsDropped: integer("events_dropped").notNull().default(0),
    eventsLeftOut: integer("events_left_out").notNull().default(0),
  },
  (table) => [
    index("shelf_tool_runs_tool").on(table.toolId, table.startedAt, table.id),
    index("shelf_tool_runs_running")
      .on(table.startedAt)
      .where(sql`${table.state} = 'running'`),
  ],
);

/** The events that wait for a tool's next background run, or that its run now has. */
export const shelfToolEvents = pgTable(
  "shelf_tool_events",
  {
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    /** One happening has the same id for every tool told of it. */
    id: uuid("id").notNull(),
    /** The order they happened in. */
    place: bigint("place", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    kind: text("kind").$type<ToolEventKind>().notNull(),
    record: text("record").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    from: text("from"),
    to: text("to"),
    /** What a `request.answered` was for, and the record it changed or started; null request for a create. */
    request: text("request").$type<RequestOutcome["request"]>(),
    about: text("about"),
    created: text("created"),
    /** How the question ended and its answer; for `question.answered` alone. */
    outcome: text("outcome").$type<ToolQuestionOutcome>(),
    answer: text("answer"),
    /** How many due times it stands for; for `schedule.due` alone. */
    dueTimes: integer("due_times"),
    /** The Projects its record is in, checked again as a run starts. */
    projectIds: jsonb("project_ids").$type<readonly string[]>().notNull(),
    /** The tools it came from, which are never told of it. */
    causes: jsonb("causes").$type<readonly string[]>().notNull().default([]),
    /** How many runs were given it. */
    tries: integer("tries").notNull().default(0),
    /** The run that has it now; null while it waits. */
    runId: uuid("run_id").references(() => shelfToolRuns.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ columns: [table.toolId, table.id] }),
    index("shelf_tool_events_place").on(table.toolId, table.place),
  ],
);

/**
 * Each tool's own folder (spec §2.19.1, "Files"), by its entry's id in Files, which no foreign key
 * reaches. No row: it never had one, or its Files space was removed. A row whose folder Files no
 * longer holds: its folder is gone, until a user has a new one made.
 */
export const shelfToolFolders = pgTable(
  "shelf_tool_folders",
  {
    toolId: uuid("tool_id")
      .primaryKey()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    filesSpaceId: uuid("files_space_id").notNull(),
    folderId: uuid("folder_id").notNull(),
    /** The tool's name it was last named after, so only a new name of the tool renames it. */
    namedAfter: text("named_after").notNull(),
    /** Its part in the move to another tools' folder, under way or ended with some left. */
    moveState: text("move_state").$type<FolderMoveState>(),
    /** Why it was left where it is. */
    moveWhy: text("move_why"),
    /** Where it is being copied to and from, for a restart to settle; null once its move ended. */
    moveLanding: jsonb("move_landing").$type<FolderLanding>(),
  },
  (table) => [index("shelf_tool_folders_files_space").on(table.filesSpaceId)],
);

/** What a move of the tools' folders left somewhere and couldn't remove. */
export const shelfToolFolderLeftovers = pgTable("shelf_tool_folder_leftovers", {
  id: uuid("id").primaryKey(),
  toolName: text("tool_name").notNull(),
  filesSpaceId: uuid("files_space_id").notNull(),
  path: text("path").notNull(),
  error: text("error").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull(),
});

/** What open tools changed in their folders, each user's within an hour of the last in one row. */
export const shelfToolFileChanges = pgTable(
  "shelf_tool_file_changes",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    openedBy: jsonb("opened_by").$type<UserMention>().notNull(),
    /** The last time. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    files: jsonb("files").$type<FileCounts>().notNull(),
  },
  (table) => [index("shelf_tool_file_changes_tool").on(table.toolId, table.at, table.id)],
);

/** What tools told the users with `office.notify` (spec §2.19.1, "Notifications"). */
export const shelfToolNotifications = pgTable(
  "shelf_tool_notifications",
  {
    id: uuid("id").primaryKey(),
    toolId: uuid("tool_id")
      .notNull()
      .references(() => shelfTools.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    /** Null for one sent in the background. */
    openedBy: jsonb("opened_by").$type<UserMention>(),
    text: text("text").notNull(),
    opens: jsonb("opens").$type<NotificationOpens>().notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (table) => [index("shelf_tool_notifications_tool").on(table.toolId, table.at, table.id)],
);
