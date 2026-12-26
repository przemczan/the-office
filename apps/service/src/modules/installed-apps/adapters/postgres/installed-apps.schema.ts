import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { InstalledAppMark, SetupCheck } from "../../domain/installed-app.js";
import type { Commands, RunAs, RunKind } from "../../domain/operations.js";
import type { TextToHide } from "../../domain/output-masking.js";
import type { Permissions } from "../../domain/permissions.js";
import type { Approver, ReadingTool, RecordAuthor, RunEnding } from "../../domain/record.js";
import type { RunningChange } from "../../domain/running-change.js";
import type { ConfirmedHostKey, HostKey, UserMention } from "../../domain/server.js";
import type { StatusFields, StatusReading } from "../../domain/status-reading.js";

/** `confirmedAt` as JSON keeps it. */
export type StoredConfirmedHostKey = Omit<ConfirmedHostKey, "confirmedAt"> & {
  readonly confirmedAt: string;
};

/** The Servers (spec §2.18, "Server"): host keys here are public, and no Server has a key of its own. */
export const servers = pgTable(
  "servers",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    address: text("address").notNull(),
    port: integer("port").notNull(),
    confirmedHostKey: jsonb("confirmed_host_key").$type<StoredConfirmedHostKey>(),
    hostKeyToConfirm: jsonb("host_key_to_confirm").$type<HostKey>(),
    unreachableReason: text("unreachable_reason"),
    testedAt: timestamp("tested_at", { withTimezone: true }).notNull(),
    addedBy: jsonb("added_by").$type<UserMention>().notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
  },
  (table) => [uniqueIndex("servers_name").on(sql`lower(${table.name})`)],
);

/** Dates inside the JSON columns are ISO texts, as JSON keeps them. */
export interface StoredKey {
  readonly publicKey: HostKey;
  readonly madeAt: string;
  readonly madeBy: UserMention;
}
export type StoredSetupCheck = Omit<SetupCheck, "checkedAt"> & { readonly checkedAt: string };
export type StoredStatus = StatusReading & { readonly readAt: string };
export interface StoredStatusFailure {
  readonly at: string;
  readonly reason: string;
}

export type StoredRunningChange = Omit<
  RunningChange,
  "startedAt" | "askedAt" | "connectionLost"
> & {
  readonly startedAt: string;
  readonly askedAt: string | null;
  readonly connectionLost: { readonly since: string; readonly triedAt: string } | null;
};

type StoredFullAccess = { readonly key: StoredKey; readonly check: StoredSetupCheck | null };

/**
 * The Installed apps (spec §2.18, "Installed app"), one removed kept for its record: it is on no
 * Server then, and its commands, Notes and Texts to hide are cleared. A key's private half is a
 * file, never here.
 */
export const installedApps = pgTable(
  "installed_apps",
  {
    id: uuid("id").primaryKey(),
    projectId: text("project_id").notNull(),
    serverId: uuid("server_id").references(() => servers.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    mark: text("mark").$type<InstalledAppMark>().notNull(),
    commands: jsonb("commands").$type<Commands>().notNull(),
    statusFields: jsonb("status_fields").$type<StatusFields>().notNull(),
    notes: text("notes").notNull(),
    notesChangedAt: timestamp("notes_changed_at", { withTimezone: true }),
    notesChangedBy: jsonb("notes_changed_by").$type<UserMention>(),
    /** What Agents may do, by operation; one missing is Off. */
    permissions: jsonb("permissions").$type<Permissions>().notNull().default({}),
    fullAccess: jsonb("full_access").$type<StoredFullAccess>(),
    hadFullAccess: boolean("had_full_access").notNull().default(false),
    /** With their values, which nothing sends back. */
    textsToHide: jsonb("texts_to_hide").$type<readonly TextToHide[]>().notNull(),
    account: text("account").notNull(),
    key: jsonb("key").$type<StoredKey>().notNull(),
    setupCheck: jsonb("setup_check").$type<StoredSetupCheck>(),
    status: jsonb("status").$type<StoredStatus>(),
    statusFailure: jsonb("status_failure").$type<StoredStatusFailure>(),
    runningChange: jsonb("running_change").$type<StoredRunningChange>(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
    addedBy: jsonb("added_by").$type<UserMention>().notNull(),
    /** The Server's name as the app was removed from it. */
    serverName: text("server_name"),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: jsonb("removed_by").$type<UserMention>(),
  },
  (table) => [
    uniqueIndex("installed_apps_name")
      .on(table.projectId, sql`lower(${table.name})`)
      .where(sql`${table.removedAt} is null`),
    index("installed_apps_server").on(table.serverId),
    check(
      "installed_apps_on_a_server_until_removed",
      sql`(${table.serverId} is null) = (${table.removedAt} is not null)`,
    ),
  ],
);

/** The records (spec §2.18, "The record"): nobody edits or deletes an entry. */
export const installedAppRecordEntries = pgTable(
  "installed_app_record_entries",
  {
    id: uuid("id").primaryKey(),
    installedAppId: uuid("installed_app_id")
      .notNull()
      .references(() => installedApps.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"operation" | "setting">().notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    /** Of a Shelf tool's reading The Office, which the release before can read; `tool` says which. */
    by: jsonb("by").$type<Exclude<RecordAuthor, { kind: "tool" }>>().notNull(),
    tool: jsonb("tool").$type<ReadingTool>(),
    // A run's.
    operation: text("operation").$type<RunKind>(),
    why: text("why"),
    commandLine: text("command_line"),
    runAs: text("run_as").$type<RunAs>(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    ending: text("ending").$type<RunEnding>(),
    reason: text("reason"),
    exitCode: integer("exit_code"),
    approvedBy: jsonb("approved_by").$type<Approver>(),
    backupSkippedBy: jsonb("backup_skipped_by").$type<UserMention>(),
    versionBefore: text("version_before"),
    versionAfter: text("version_after"),
    backupRunId: uuid("backup_run_id"),
    updateRunId: uuid("update_run_id"),
    /** Masked before it came here. */
    output: text("output"),
    cutBytes: bigint("cut_bytes", { mode: "number" }).notNull().default(0),
    // A setting's.
    what: text("what"),
    from: text("from_value"),
    to: text("to_value"),
    proposedBy: text("proposed_by"),
  },
  (table) => [
    index("installed_app_record_entries_newest").on(
      table.installedAppId,
      table.at.desc(),
      table.id.desc(),
    ),
  ],
);

/** The chats opened to propose an app's commands: each may propose for that one app (spec §2.18). */
export const installedAppCommandChats = pgTable("installed_app_command_chats", {
  threadId: text("thread_id").primaryKey(),
  installedAppId: uuid("installed_app_id")
    .notNull()
    .references(() => installedApps.id, { onDelete: "cascade" }),
});
