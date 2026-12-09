import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * The searchable words of an entry's name (spec §2.17, "Search"), under the `simple` configuration
 * as Work's search reads records: punctuation is made a space first, so `notes.md` splits into
 * `notes` and `md`. `files_space_entries_name_search` is on this very expression, so a search must
 * use it unchanged to read the index.
 */
export function nameSearchVector(name: AnyPgColumn): SQL {
  return sql`to_tsvector('simple', regexp_replace(${name}, '[[:punct:][:space:]]+', ' ', 'g'))`;
}
