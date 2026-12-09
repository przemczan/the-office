import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, lt, or, sql, type SQL } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { HistoryEntry, HistoryEntryToKeep } from "../../domain/history-entry.js";
import {
  FilesSpaceHistoryRepository,
  type HistoryNarrowing,
} from "../../ports/files-space-history-repository.js";
import { filesSpaceHistory } from "./files.schema.js";

type HistoryRow = typeof filesSpaceHistory.$inferSelect;

/** Each Files space's History in `files_space_history`; removing the Files space deletes it. */
@Injectable()
export class PostgresFilesSpaceHistory extends FilesSpaceHistoryRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(entry: HistoryEntryToKeep): Promise<HistoryEntry> {
    const [row] = await this.database
      .insert(filesSpaceHistory)
      .values({
        filesSpaceId: entry.filesSpaceId,
        change: entry.change,
        entryId: entry.entryId,
        path: entry.path,
        toPath: entry.toPath,
        detail: entry.detail,
        madeBy: entry.madeBy.author,
        askedBy: entry.madeBy.askedBy,
        threadId: entry.madeBy.threadId ?? null,
        at: entry.at,
      })
      .returning();
    if (row === undefined) throw new Error("The History entry wasn't kept.");
    return entryOf(row);
  }

  async page(
    filesSpaceId: string,
    narrowing: HistoryNarrowing,
    after: number | undefined,
    limit: number,
  ): Promise<readonly HistoryEntry[]> {
    const rows = await this.database
      .select()
      .from(filesSpaceHistory)
      .where(
        and(
          eq(filesSpaceHistory.filesSpaceId, filesSpaceId),
          narrowed(narrowing),
          after === undefined ? undefined : lt(filesSpaceHistory.id, after),
        ),
      )
      .orderBy(desc(filesSpaceHistory.id))
      .limit(limit);
    return rows.map(entryOf);
  }

  async count(filesSpaceId: string, narrowing: HistoryNarrowing): Promise<number> {
    const [row] = await this.database
      .select({ total: count() })
      .from(filesSpaceHistory)
      .where(and(eq(filesSpaceHistory.filesSpaceId, filesSpaceId), narrowed(narrowing)));
    return row?.total ?? 0;
  }
}

/**
 * A folder's History holds the changes to it and to what is below it now, by id, so it follows
 * them through a move or a rename, and the changes at or below its path then, which names what has
 * left it since.
 */
function narrowed(narrowing: HistoryNarrowing): SQL | undefined {
  switch (narrowing.kind) {
    case "all":
      return undefined;
    case "entry":
      return eq(filesSpaceHistory.entryId, narrowing.entryId);
    case "below": {
      const ids =
        narrowing.entryIds.length === 0
          ? undefined
          : sql`${filesSpaceHistory.entryId} = any(${toUuidArray(narrowing.entryIds)})`;
      return or(
        ids,
        atOrBelow(filesSpaceHistory.path, narrowing.path),
        atOrBelow(filesSpaceHistory.toPath, narrowing.path),
      );
    }
  }
}

function atOrBelow(
  column: typeof filesSpaceHistory.path | typeof filesSpaceHistory.toPath,
  path: string,
): SQL {
  // starts_with rather than LIKE, whose wildcards a path may hold.
  return sql`(${column} = ${path} or starts_with(${column}, ${`${path}/`}))`;
}

function toUuidArray(ids: readonly string[]): SQL {
  return sql`${`{${ids.join(",")}}`}::uuid[]`;
}

function entryOf(row: HistoryRow): HistoryEntry {
  return {
    id: row.id,
    filesSpaceId: row.filesSpaceId,
    change: row.change,
    entryId: row.entryId,
    path: row.path,
    toPath: row.toPath,
    detail: row.detail,
    madeBy: {
      author: row.madeBy,
      askedBy: row.askedBy,
      ...(row.threadId !== null && { threadId: row.threadId }),
    },
    at: row.at,
  };
}
