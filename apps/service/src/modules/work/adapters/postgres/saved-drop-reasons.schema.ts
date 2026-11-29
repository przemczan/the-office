import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** The Office-wide list of Saved Drop reasons; it names no other record, so it has a file of its own. */
export const savedDropReasons = pgTable(
  "saved_drop_reasons",
  {
    id: uuid("id").primaryKey(),
    words: text("words").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("saved_drop_reasons_words").on(sql`lower(${table.words})`)],
);
