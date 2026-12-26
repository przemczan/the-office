import { sql } from "drizzle-orm";
import {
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
import type { Declaration } from "../../domain/declaration.js";
import type { CopyBefore } from "../../domain/saved-data.js";
import type { ShelfToolAuthor, UserMention } from "../../domain/shelf-tool.js";
import type { ToolAccess } from "../../domain/tool-access.js";
import type { ToolCallRefusalCode } from "../../domain/tool-call.js";
import type { CreateContent, CreatedRecord, CreateState } from "../../domain/tool-create.js";
import type { WaitReason } from "../../domain/version-review.js";

/** A version saved before a field was added to the declaration has none of it. */
export type StoredDeclaration = Pick<Declaration, "format" | "page"> & Partial<Declaration>;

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
    versionInUse: integer("version_in_use"),
    waitingVersion: integer("waiting_version"),
    lastVersion: integer("last_version").notNull(),
    access: jsonb("access").$type<ToolAccess>().notNull().default({}),
    /** The ids of the Projects it reads; every Project when null. */
    projects: jsonb("projects").$type<readonly string[]>(),
    dataFormat: integer("data_format").notNull().default(1),
    /** Counts every change of the saved data; a value keeps the count of its last change. */
    dataRevision: integer("data_revision").notNull().default(0),
    dataChangedAt: timestamp("data_changed_at", { withTimezone: true }),
    switchedOffBy: jsonb("switched_off_by").$type<ShelfToolAuthor>(),
    switchedOffAt: timestamp("switched_off_at", { withTimezone: true }),
    removedBy: jsonb("removed_by").$type<ShelfToolAuthor>(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (table) => [
    index("shelf_tools_removed_at")
      .on(table.removedAt)
      .where(sql`${table.removedAt} is not null`),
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
    openedBy: jsonb("opened_by").$type<UserMention>().notNull(),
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
  (table) => [index("shelf_tool_creates_tool").on(table.toolId, table.at, table.id)],
);
