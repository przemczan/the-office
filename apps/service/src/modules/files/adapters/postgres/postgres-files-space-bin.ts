import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { BinItem } from "../../domain/bin-item.js";
import {
  FilesSpaceBinRepository,
  type BinNarrowing,
  type BinPageCursor,
} from "../../ports/files-space-bin-repository.js";
import { filesSpaceBin } from "./files.schema.js";

type Row = typeof filesSpaceBin.$inferSelect;

/** Each Files space's bin in `files_space_bin`; a row deleted for good stays. */
@Injectable()
export class PostgresFilesSpaceBin extends FilesSpaceBinRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(item: BinItem): Promise<void> {
    await this.database
      .insert(filesSpaceBin)
      .values({ ...item, entriesBelow: [...item.entriesBelow] });
  }

  async get(filesSpaceId: string, id: string): Promise<BinItem | undefined> {
    const [row] = await this.database
      .select()
      .from(filesSpaceBin)
      .where(and(eq(filesSpaceBin.filesSpaceId, filesSpaceId), eq(filesSpaceBin.id, id)));
    return row === undefined ? undefined : itemOf(row);
  }

  async page(
    filesSpaceId: string,
    narrowing: BinNarrowing,
    after: BinPageCursor | undefined,
    limit: number,
    name?: string,
  ): Promise<readonly BinItem[]> {
    const rows = await this.database
      .select()
      .from(filesSpaceBin)
      .where(
        and(
          inBinNow(filesSpaceId),
          narrowed(narrowing),
          named(name),
          after === undefined
            ? undefined
            : or(
                lt(filesSpaceBin.deletedAt, after.deletedAt),
                and(eq(filesSpaceBin.deletedAt, after.deletedAt), gt(filesSpaceBin.id, after.id)),
              ),
        ),
      )
      .orderBy(desc(filesSpaceBin.deletedAt), asc(filesSpaceBin.id))
      .limit(limit);
    return rows.map(itemOf);
  }

  async count(filesSpaceId: string, narrowing: BinNarrowing, name?: string): Promise<number> {
    const [row] = await this.database
      .select({ count: count() })
      .from(filesSpaceBin)
      .where(and(inBinNow(filesSpaceId), narrowed(narrowing), named(name)));
    return row?.count ?? 0;
  }

  async bytesBelow(filesSpaceId: string, path: string): Promise<number> {
    const [row] = await this.database
      .select({
        bytes: sql<number>`coalesce(sum(${filesSpaceBin.size} + (
          select coalesce(sum((below ->> 'size')::bigint), 0)
          from jsonb_array_elements(${filesSpaceBin.entriesBelow}) as below
        )), 0)`.mapWith(Number),
      })
      .from(filesSpaceBin)
      .where(and(inBinNow(filesSpaceId), sql`starts_with(${filesSpaceBin.wasAt}, ${`${path}/`})`));
    return row?.bytes ?? 0;
  }

  async newestHolding(entryId: string): Promise<BinItem | undefined> {
    // `@>` reads an entry below a deleted folder out of `entries_below`, by its id alone.
    const [row] = await this.database
      .select()
      .from(filesSpaceBin)
      .where(
        and(
          isNull(filesSpaceBin.deletedForGoodAt),
          or(
            eq(filesSpaceBin.entryId, entryId),
            sql`${filesSpaceBin.entriesBelow} @> ${JSON.stringify([{ id: entryId }])}::jsonb`,
          ),
        ),
      )
      .orderBy(desc(filesSpaceBin.deletedAt), asc(filesSpaceBin.id))
      .limit(1);
    return row === undefined ? undefined : itemOf(row);
  }

  async newestDeletedForGood(entryId: string): Promise<BinItem | undefined> {
    const [row] = await this.database
      .select()
      .from(filesSpaceBin)
      .where(
        and(
          isNotNull(filesSpaceBin.deletedForGoodAt),
          or(
            eq(filesSpaceBin.entryId, entryId),
            sql`${filesSpaceBin.entriesBelow} @> ${JSON.stringify([{ id: entryId }])}::jsonb`,
          ),
        ),
      )
      .orderBy(desc(filesSpaceBin.deletedAt), asc(filesSpaceBin.id))
      .limit(1);
    return row === undefined ? undefined : itemOf(row);
  }

  async inBin(filesSpaceId: string): Promise<readonly BinItem[]> {
    const rows = await this.database
      .select()
      .from(filesSpaceBin)
      .where(inBinNow(filesSpaceId))
      .orderBy(desc(filesSpaceBin.deletedAt), asc(filesSpaceBin.id));
    return rows.map(itemOf);
  }

  async due(now: Date, limit: number): Promise<readonly BinItem[]> {
    // Read through `files_space_bin_due`, whose predicate is the `is null` below.
    const rows = await this.database
      .select()
      .from(filesSpaceBin)
      .where(and(isNull(filesSpaceBin.deletedForGoodAt), lte(filesSpaceBin.deleteForGoodAt, now)))
      .orderBy(asc(filesSpaceBin.deleteForGoodAt), asc(filesSpaceBin.id))
      .limit(limit);
    return rows.map(itemOf);
  }

  async markDeletedForGood(filesSpaceId: string, ids: readonly string[], at: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.database
      .update(filesSpaceBin)
      .set({ deletedForGoodAt: at })
      .where(
        and(
          eq(filesSpaceBin.filesSpaceId, filesSpaceId),
          inArray(filesSpaceBin.id, [...ids]),
          isNull(filesSpaceBin.deletedForGoodAt),
        ),
      );
  }

  async remove(filesSpaceId: string, id: string): Promise<void> {
    await this.database
      .delete(filesSpaceBin)
      .where(and(eq(filesSpaceBin.filesSpaceId, filesSpaceId), eq(filesSpaceBin.id, id)));
  }

  async latestOfEntries(filesSpaceId: string, entryIds: readonly string[]): Promise<BinItem[]> {
    if (entryIds.length === 0) return [];
    const rows = await this.database
      .selectDistinctOn([filesSpaceBin.entryId])
      .from(filesSpaceBin)
      .where(
        and(
          eq(filesSpaceBin.filesSpaceId, filesSpaceId),
          inArray(filesSpaceBin.entryId, [...entryIds]),
        ),
      )
      .orderBy(filesSpaceBin.entryId, desc(filesSpaceBin.deletedAt), asc(filesSpaceBin.id));
    return rows.map(itemOf);
  }
}

function inBinNow(filesSpaceId: string): SQL | undefined {
  return and(eq(filesSpaceBin.filesSpaceId, filesSpaceId), isNull(filesSpaceBin.deletedForGoodAt));
}

/**
 * The items whose name holds `name`, any case: `strpos` rather than `like`, so no character of it
 * is a wildcard.
 */
function named(name: string | undefined): SQL | undefined {
  if (name === undefined) return undefined;
  return sql`strpos(lower(${filesSpaceBin.name}), lower(${name}::text)) > 0`;
}

function narrowed(narrowing: BinNarrowing): SQL | undefined {
  switch (narrowing.kind) {
    case "all":
      return undefined;
    case "below":
      // `starts_with` rather than `like`, so a `%` or `_` in a name is no wildcard.
      return or(
        eq(filesSpaceBin.wasAt, narrowing.path),
        sql`starts_with(${filesSpaceBin.wasAt}, ${`${narrowing.path}/`})`,
      );
    case "entry":
      return eq(filesSpaceBin.entryId, narrowing.entryId);
    case "versions":
      return and(
        eq(filesSpaceBin.entryId, narrowing.entryId),
        eq(filesSpaceBin.reason, "replaced"),
      );
  }
}

function itemOf(row: Row): BinItem {
  return row;
}
