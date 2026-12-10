import { sql } from "drizzle-orm";
import { check, index, pgTable, uuid } from "drizzle-orm/pg-core";
import { decisions, threadMessages } from "./threads.schema.js";

/**
 * The files and folders a Thread's message or a Decision's context mentions (spec §5.3, "Files is
 * reached through ports of the reader's own"). A Files space and its entries are Files' records,
 * named by id alone with no foreign key, so a Mention outlives a removed Files space.
 */
export const threadFilesSpaceMentions = pgTable(
  "thread_files_space_mentions",
  {
    threadMessageId: uuid("thread_message_id").references(() => threadMessages.id, {
      onDelete: "cascade",
    }),
    decisionId: uuid("decision_id").references(() => decisions.id, { onDelete: "cascade" }),
    filesSpaceId: uuid("files_space_id").notNull(),
    entryId: uuid("entry_id").notNull(),
  },
  (table) => [
    index("thread_files_space_mentions_message").on(table.threadMessageId),
    index("thread_files_space_mentions_decision").on(table.decisionId),
    index("thread_files_space_mentions_entry").on(table.filesSpaceId, table.entryId),
    // Linked from and a delete's link count look entries up by id alone.
    index("thread_files_space_mentions_entry_id").on(table.entryId),
    check(
      "thread_files_space_mentions_one_owner",
      sql`num_nonnulls(${table.threadMessageId}, ${table.decisionId}) = 1`,
    ),
  ],
);
