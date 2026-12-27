import { sql } from "drizzle-orm";
import {
  bigint,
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
import type { BackgroundPart, Declaration } from "../../domain/declaration.js";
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
import type { FolderLanding, FolderMoveState } from "../../domain/tool-folder.js";
import type { AllowedSites } from "../../domain/named-sites.js";
import type { ToolAccess } from "../../domain/tool-access.js";
import type { ToolCallRefusalCode } from "../../domain/tool-call.js";
import type { CreateContent, CreatedRecord, CreateState } from "../../domain/tool-create.js";
import type { ToolEventKind } from "../../domain/tool-event.js";
import type { NotificationOpens } from "../../domain/tool-notification.js";
import type { ToolSchedule } from "../../domain/tool-schedule.js";
import type { SecretCount } from "../../domain/tool-secret.js";
import type { WaitReason } from "../../domain/version-review.js";
import type { OneChoice, StoredRowProjects } from "./previous-release-projects.js";

/** A version saved before a field was added to the declaration has none of it. */
export type StoredDeclaration = Pick<Declaration, "format" | "page"> &
  Partial<Omit<Declaration, "background">> & {
    readonly background?:
      (Omit<BackgroundPart, "schedule"> & Partial<Pick<BackgroundPart, "schedule">>) | null;
  };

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
    waitsFor: jsonb("waits_for").$type<readonly WaitReason[]>().notNull().default([]),
  },
  (table) => [primaryKey({ columns: [table.toolId, table.number] })],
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
  },
  (table) => [
    index("shelf_tool_creates_tool").on(table.toolId, table.at, table.id),
    index("shelf_tool_creates_record").on(table.recordId),
  ],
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
    created: text("created"),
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
