import { sql } from "drizzle-orm";
import { bigint, check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type {
  ChangedWorkKind,
  FilesSpaceWorkChange,
  MentioningRecordKind,
} from "../../domain/files-space-links.js";
import { ideas, initiatives, tasks, type AuthorRow, type CreatorRow } from "./work.schema.js";

// Work's side of the Files space (spec §5.3, "Files is reached through ports of the reader's own").
// A Files space and its entries are Files' records, named by id alone with no foreign key, so a
// link outlives a removed Files space and shows "Files space removed".

/**
 * A Files space link Attachment of one Idea, Initiative or Task, kept apart from `attachments`,
 * whose kinds the release before reads. A link goes with its owner, so the release before, which
 * knows no links, can still discard a never-started Task.
 */
export const filesSpaceLinks = pgTable(
  "files_space_links",
  {
    id: uuid("id").primaryKey(),
    ideaId: uuid("idea_id").references(() => ideas.id, { onDelete: "cascade" }),
    initiativeId: uuid("initiative_id").references(() => initiatives.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    filesSpaceId: uuid("files_space_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    addedBy: jsonb("added_by").$type<AuthorRow>().notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("files_space_links_idea").on(table.ideaId),
    index("files_space_links_initiative").on(table.initiativeId),
    index("files_space_links_task").on(table.taskId),
    index("files_space_links_entry").on(table.filesSpaceId, table.entryId),
    // Linked from and a delete's link count look entries up by id alone.
    index("files_space_links_entry_id").on(table.entryId),
    check(
      "files_space_links_one_owner",
      sql`num_nonnulls(${table.ideaId}, ${table.initiativeId}, ${table.taskId}) = 1`,
    ),
  ],
);

/**
 * The files and folders a record's text mentions. A Handover note's are recorded once its Stage
 * run ends, keyed by the Stage run (Pipelines' record), so each run's note keeps its own.
 */
export const workFilesSpaceMentions = pgTable(
  "work_files_space_mentions",
  {
    recordKind: text("record_kind").$type<MentioningRecordKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    /** A Handover note's Stage run; null for every other text. */
    stageRunId: uuid("stage_run_id"),
    filesSpaceId: uuid("files_space_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    /** Who wrote the text that mentions it, and when, as Linked from shows them. */
    mentionedBy: jsonb("mentioned_by").$type<CreatorRow>().notNull(),
    mentionedAt: timestamp("mentioned_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("work_files_space_mentions_record").on(table.recordKind, table.recordId),
    index("work_files_space_mentions_entry").on(table.filesSpaceId, table.entryId),
    index("work_files_space_mentions_entry_id").on(table.entryId),
  ],
);

/**
 * The changes an Agent made in the Files spaces for a Task or an Initiative, as its History shows
 * them (spec §2.17, "Changes on the work's History"): one entry per Stage run, or per turn of
 * another Thread.
 */
export const filesSpaceChanges = pgTable(
  "files_space_changes",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    recordKind: text("record_kind").$type<ChangedWorkKind>().notNull(),
    recordId: uuid("record_id").notNull(),
    /** The Stage run that made them; null for another Thread's turn. */
    stageRunId: uuid("stage_run_id"),
    /** The Thread whose turn made them; Conversations' record. */
    threadId: uuid("thread_id"),
    changes: jsonb("changes").$type<readonly FilesSpaceWorkChange[]>().notNull(),
    madeBy: jsonb("made_by").$type<AuthorRow>().notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (table) => [index("files_space_changes_record").on(table.recordKind, table.recordId)],
);
