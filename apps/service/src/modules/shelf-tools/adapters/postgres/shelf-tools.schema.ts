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
import type { ShelfToolAuthor } from "../../domain/shelf-tool.js";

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
    versionInUse: integer("version_in_use").notNull(),
    lastVersion: integer("last_version").notNull(),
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
    declaration: jsonb("declaration").$type<Declaration>().notNull(),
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
