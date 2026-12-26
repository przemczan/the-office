import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { EntryBelow } from "../../domain/bin-item.js";
import type {
  AskedBy,
  BinReason,
  CopyState,
  CredentialField,
  CredentialPlace,
  EntryKind,
  FilesSpaceAuthor,
  HistoryChange,
  NameProblem,
  OnClash,
  StorageKind,
  StorageSettings,
} from "../../domain/files-space-records.js";
import { nameSearchVector } from "./name-search.js";

// The Files space's tables (spec §5.3, "The Files space's first migrations"). Kinds and states are
// text with no CHECK, so a later value needs no contracting migration. Foreign keys stay inside
// Files: no other module reads these tables, and Work's and Conversations' links name a Files space
// and an entry by id alone.

/** Each Files space: its storage's plain settings and root folder, and its state. */
export const filesSpaces = pgTable("files_spaces", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  storageKind: text("storage_kind").$type<StorageKind>().notNull(),
  storage: jsonb("storage").$type<StorageSettings>().notNull(),
  /** A local-disk Files space's named folder, null for the default; a key prefix or share path. */
  rootFolder: text("root_folder"),
  /** Unreachable (spec §2.17, "Connection check"): the error, its credentials hidden, and since. */
  unreachableError: text("unreachable_error"),
  unreachableSince: timestamp("unreachable_since", { withTimezone: true }),
  lastAnsweredAt: timestamp("last_answered_at", { withTimezone: true }),
  addedBy: jsonb("added_by").$type<FilesSpaceAuthor>().notNull(),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
});

/**
 * A storage's credentials, which only its adapters read: the storage in use's (`current`), and the
 * new storage's while a copy goes there (`new`).
 */
export const filesSpaceCredentials = pgTable(
  "files_space_credentials",
  {
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    place: text("place").$type<CredentialPlace>().notNull(),
    field: text("field").$type<CredentialField>().notNull(),
    value: text("value").notNull(),
  },
  (table) => [primaryKey({ columns: [table.filesSpaceId, table.place, table.field] })],
);

/**
 * The index (spec §2.17, "The index"): a cache of each Files space's files and folders, the root
 * folder among them with an empty path. `path_key` is the path in NFC, case-folded, as the name
 * rule compares names.
 */
export const filesSpaceEntries = pgTable(
  "files_space_entries",
  {
    id: uuid("id").primaryKey(),
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    /** Null for the root folder. */
    parentId: uuid("parent_id"),
    path: text("path").notNull(),
    name: text("name").notNull(),
    kind: text("kind").$type<EntryKind>().notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    modifiedAt: timestamp("modified_at", { withTimezone: true }),
    changeTag: text("change_tag"),
    mediaType: text("media_type"),
    /** Whether a file is a text file, judged as an Attachment is; null for a folder. */
    text: boolean("text"),
    nameProblems: jsonb("name_problems").$type<readonly NameProblem[]>().notNull().default([]),
    pathKey: text("path_key").notNull(),
  },
  (table) => [
    uniqueIndex("files_space_entries_path").on(table.filesSpaceId, table.pathKey),
    index("files_space_entries_folder").on(table.filesSpaceId, table.parentId),
    index("files_space_entries_name_search").using("gin", nameSearchVector(table.name)),
  ],
);

/**
 * The bin (spec §2.17, "The bin"): each thing deleted or replaced, under its entry's id, which a
 * file's versions share. A row deleted for good stays with `deleted_for_good_at`, so a link to its
 * entry shows Deleted rather than Gone.
 */
export const filesSpaceBin = pgTable(
  "files_space_bin",
  {
    id: uuid("id").primaryKey(),
    entryId: uuid("entry_id").notNull(),
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    kind: text("kind").$type<EntryKind>().notNull(),
    name: text("name").notNull(),
    /** The path it is restored to. */
    wasAt: text("was_at").notNull(),
    /** Where it lies in `.office/bin/`. */
    binPath: text("bin_path").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    reason: text("reason").$type<BinReason>().notNull(),
    deletedBy: jsonb("deleted_by").$type<FilesSpaceAuthor>().notNull(),
    /** The work an Agent deleted or replaced it for; null for a user's own (migration 0248). */
    deletedFor: jsonb("deleted_for").$type<AskedBy>(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull(),
    deleteForGoodAt: timestamp("delete_for_good_at", { withTimezone: true }).notNull(),
    /** When it was deleted for good, by the Bin period or a user; null while it is in the bin. */
    deletedForGoodAt: timestamp("deleted_for_good_at", { withTimezone: true }),
    /** A deleted folder's files and folders, each by its id and path from it, so a restore keeps them. */
    entriesBelow: jsonb("entries_below").$type<readonly EntryBelow[]>().notNull().default([]),
  },
  (table) => [
    index("files_space_bin_entry").on(table.filesSpaceId, table.entryId),
    index("files_space_bin_newest").on(table.filesSpaceId, table.deletedAt.desc()),
    index("files_space_bin_due")
      .on(table.deleteForGoodAt)
      .where(sql`${table.deletedForGoodAt} is null`),
  ],
);

/** Unfinished uploads (spec §2.17, "Writing in parts"), dropped once past `expires_at`. */
export const filesSpaceUploads = pgTable(
  "files_space_uploads",
  {
    id: uuid("id").primaryKey(),
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    targetPath: text("target_path").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    partsReceived: integer("parts_received").notNull().default(0),
    /** What the storage's adapter needs to go on with the write, such as an S3 multipart upload's id. */
    writeToken: jsonb("write_token").$type<Readonly<Record<string, string>>>().notNull(),
    onClash: text("on_clash").$type<OnClash>().notNull(),
    startedBy: jsonb("started_by").$type<FilesSpaceAuthor>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("files_space_uploads_files_space").on(table.filesSpaceId),
    index("files_space_uploads_expiry").on(table.expiresAt),
  ],
);

/**
 * A Files space's History (spec §2.17, "A Files space's History"), kept until the Files space is
 * removed. `to_path` is a move's, rename's or copy's target; `detail` what a change needs beyond
 * its paths, such as a storage change's places.
 */
export const filesSpaceHistory = pgTable(
  "files_space_history",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    change: text("change").$type<HistoryChange>().notNull(),
    /** Null for a change of the whole Files space. */
    entryId: uuid("entry_id"),
    path: text("path"),
    toPath: text("to_path"),
    detail: jsonb("detail").$type<Readonly<Record<string, unknown>>>(),
    madeBy: jsonb("made_by").$type<FilesSpaceAuthor>().notNull(),
    /** The work an Agent's change was made for; null for a user's own change. */
    askedBy: jsonb("asked_by").$type<AskedBy>(),
    /** The Thread whose session made an Agent's change; null for a user's own change. */
    threadId: text("thread_id"),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("files_space_history_newest").on(table.filesSpaceId, table.at.desc()),
    index("files_space_history_entry").on(table.filesSpaceId, table.entryId),
  ],
);

/** A copy to a new storage (spec §2.17, "The copy"), kept once it ends with how it ended. */
export const filesSpaceCopies = pgTable(
  "files_space_copies",
  {
    id: uuid("id").primaryKey(),
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    /** The new storage's plain settings and root folder; its credentials are `new` ones. */
    toStorage: jsonb("to_storage")
      .$type<{ readonly storage: StorageSettings; readonly rootFolder: string | null }>()
      .notNull(),
    state: text("state").$type<CopyState>().notNull(),
    filesDone: integer("files_done").notNull().default(0),
    filesTotal: integer("files_total").notNull(),
    bytesDone: bigint("bytes_done", { mode: "number" }).notNull().default(0),
    bytesTotal: bigint("bytes_total", { mode: "number" }).notNull(),
    /** The storage's error a failed copy ended with, its credentials hidden. */
    error: text("error"),
    startedBy: jsonb("started_by").$type<FilesSpaceAuthor>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    // One copy of a Files space at a time (spec §2.17, "The copy").
    uniqueIndex("files_space_copies_one_running")
      .on(table.filesSpaceId)
      .where(sql`${table.endedAt} is null`),
  ],
);

/**
 * Each Project's Project space (spec §2.17, "Project space"): a folder of a Files space, by its
 * entry's id, so it follows the folder. The Project is Projects' record, named by id alone.
 */
export const projectSpaces = pgTable(
  "project_spaces",
  {
    projectId: text("project_id").primaryKey(),
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    folderEntryId: uuid("folder_entry_id").notNull(),
    setBy: jsonb("set_by").$type<FilesSpaceAuthor>().notNull(),
    setAt: timestamp("set_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("project_spaces_files_space").on(table.filesSpaceId)],
);

/**
 * The tools' folder (spec §2.17, "The tools' folder"), in one row: a folder of a Files space, by its
 * entry's id, so it follows the folder.
 */
export const toolsFolder = pgTable(
  "files_tools_folder",
  {
    id: smallint("id").primaryKey().default(1),
    filesSpaceId: uuid("files_space_id")
      .notNull()
      .references(() => filesSpaces.id, { onDelete: "cascade" }),
    folderEntryId: uuid("folder_entry_id").notNull(),
    setBy: jsonb("set_by").$type<FilesSpaceAuthor>().notNull(),
    setAt: timestamp("set_at", { withTimezone: true }).notNull(),
  },
  (table) => [check("files_tools_folder_one_row", sql`${table.id} = 1`)],
);

/** The Upload size limit, in bytes, and the Bin period, in days (spec §2.17 Defaults), in one row. */
export const filesSpaceSettings = pgTable(
  "files_space_settings",
  {
    id: smallint("id").primaryKey().default(1),
    uploadSizeLimit: bigint("upload_size_limit", { mode: "number" })
      .notNull()
      .default(5_000_000_000),
    binPeriodDays: integer("bin_period_days").notNull().default(30),
  },
  (table) => [
    check("files_space_settings_one_row", sql`${table.id} = 1`),
    check(
      "files_space_settings_upload_size_limit",
      sql`${table.uploadSizeLimit} between 1000000 and 80000000000`,
    ),
    check("files_space_settings_bin_period_days", sql`${table.binPeriodDays} between 1 and 365`),
  ],
);
