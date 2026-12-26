import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  FilesSpaceIndexRepository,
  type EntryToKeep,
  type FolderPageCursor,
  type FolderTotals,
  type IndexedEntry,
  type IndexFolderPage,
  type PlacedEntry,
} from "../../ports/files-space-index-repository.js";
import { filesSpaceEntries } from "./files.schema.js";
import { nameSearchVector } from "./name-search.js";

/** How many entries one statement writes. */
const ROWS_PER_BATCH = 500;

/**
 * How many files and folders a folder holds, read with each entry; the folder index
 * (`files_space_entries_folder`) answers it. The outer row's columns are named by the table in
 * full: Drizzle writes a column bare inside `sql`, which the subquery would read as its own.
 */
const itemCount = sql<number | null>`case when ${filesSpaceEntries.kind} = 'folder' then (
  select count(*)::int from files_space_entries as children
  where children.files_space_id = files_space_entries.files_space_id
    and children.parent_id = files_space_entries.id
) end`;

const listedColumns = { ...getTableColumns(filesSpaceEntries), itemCount };

/** Folders first, as a listing shows them. */
const kindRank = sql<number>`(case when ${filesSpaceEntries.kind} = 'folder' then 0 else 1 end)`;

/** Keys compared code point by code point, as the in-memory sort and the cursor compare them. */
const keyInOrder = sql`(${filesSpaceEntries.pathKey} collate "C")`;

const nameVector = nameSearchVector(filesSpaceEntries.name);

type Row = typeof filesSpaceEntries.$inferSelect & { readonly itemCount: number | null };
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

@Injectable()
export class PostgresFilesSpaceIndex extends FilesSpaceIndexRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async root(filesSpaceId: string): Promise<IndexedEntry | undefined> {
    const [row] = await this.listed(
      and(eq(filesSpaceEntries.filesSpaceId, filesSpaceId), isNull(filesSpaceEntries.parentId)),
    );
    return row;
  }

  async keepRoot(filesSpaceId: string, id: string): Promise<IndexedEntry> {
    await this.database
      .insert(filesSpaceEntries)
      .values({
        id,
        filesSpaceId,
        parentId: null,
        path: "",
        name: "",
        kind: "folder",
        size: 0,
        nameProblems: [],
        pathKey: "",
      })
      .onConflictDoNothing({ target: [filesSpaceEntries.filesSpaceId, filesSpaceEntries.pathKey] });
    const root = await this.root(filesSpaceId);
    if (root === undefined) throw new Error(`The root of ${filesSpaceId} wasn't kept.`);
    return root;
  }

  async entry(filesSpaceId: string, id: string): Promise<IndexedEntry | undefined> {
    const [row] = await this.listed(
      and(eq(filesSpaceEntries.filesSpaceId, filesSpaceId), eq(filesSpaceEntries.id, id)),
    );
    return row;
  }

  async entryAnywhere(id: string): Promise<IndexedEntry | undefined> {
    const [row] = await this.listed(eq(filesSpaceEntries.id, id));
    return row;
  }

  async entriesAnywhere(ids: readonly string[]): Promise<IndexedEntry[]> {
    if (ids.length === 0) return [];
    return this.listed(inArray(filesSpaceEntries.id, [...new Set(ids)]));
  }

  async idsBelow(filesSpaceId: string, id: string): Promise<string[]> {
    const entry = await this.entry(filesSpaceId, id);
    if (entry === undefined || entry.kind !== "folder") return [];
    const rows = await this.database
      .select({ id: filesSpaceEntries.id })
      .from(filesSpaceEntries)
      .where(
        and(
          eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
          // The root's key is empty, and every other entry is below it.
          entry.pathKey === "" ? undefined : atOrBelow(entry.pathKey),
          ne(filesSpaceEntries.id, entry.id),
        ),
      );
    return rows.map((row) => row.id);
  }

  async totalsBelow(filesSpaceId: string, folderId: string): Promise<FolderTotals> {
    const folder = await this.entry(filesSpaceId, folderId);
    if (folder === undefined) return { files: 0, bytes: 0 };
    const [totals] = await this.database
      .select({
        files: count(),
        bytes: sql<number>`coalesce(sum(${filesSpaceEntries.size}), 0)`.mapWith(Number),
      })
      .from(filesSpaceEntries)
      .where(
        and(
          eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
          eq(filesSpaceEntries.kind, "file"),
          folder.pathKey === "" ? undefined : atOrBelow(folder.pathKey),
        ),
      );
    return totals ?? { files: 0, bytes: 0 };
  }

  async emptyFolders(filesSpaceId: string, folderId: string): Promise<string[]> {
    const folder = await this.entry(filesSpaceId, folderId);
    if (folder === undefined) return [];
    const rows = await this.database
      .select({ id: filesSpaceEntries.id })
      .from(filesSpaceEntries)
      .where(
        and(
          eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
          eq(filesSpaceEntries.kind, "folder"),
          folder.pathKey === "" ? undefined : atOrBelow(folder.pathKey),
          eq(itemCount, 0),
        ),
      );
    return rows.map((row) => row.id);
  }

  async atKeys(filesSpaceId: string, pathKeys: readonly string[]): Promise<IndexedEntry[]> {
    if (pathKeys.length === 0) return [];
    return this.listed(
      and(
        eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
        inArray(filesSpaceEntries.pathKey, [...pathKeys]),
      ),
    );
  }

  children(filesSpaceId: string, folderId: string): Promise<IndexedEntry[]> {
    return this.listed(
      and(
        eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
        eq(filesSpaceEntries.parentId, folderId),
      ),
    );
  }

  async folderPage(
    filesSpaceId: string,
    folderId: string,
    after: FolderPageCursor | undefined,
    limit: number,
  ): Promise<IndexFolderPage> {
    const afterCursor =
      after === undefined
        ? undefined
        : sql`(${kindRank}, ${keyInOrder}) > (${after.kind === "folder" ? 0 : 1}, (${after.pathKey}::text collate "C"))`;
    const rows = await this.database
      .select(listedColumns)
      .from(filesSpaceEntries)
      .where(
        and(
          eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
          eq(filesSpaceEntries.parentId, folderId),
          afterCursor,
        ),
      )
      .orderBy(asc(kindRank), asc(keyInOrder))
      .limit(limit + 1);
    const entries = rows.slice(0, limit).map(entryOf);
    const last = entries.at(-1);
    return {
      entries,
      next: rows.length > limit && last ? { kind: last.kind, pathKey: last.pathKey } : undefined,
    };
  }

  async ancestors(filesSpaceId: string, id: string): Promise<IndexedEntry[]> {
    const entry = await this.entry(filesSpaceId, id);
    if (entry === undefined || entry.parentId === null) return [];
    // A child's key starts with its folder's key and a `/`, and no name holds a `/`, so the
    // ancestors' keys are the key's starts before each `/`, and the root's empty key.
    const names = entry.pathKey.split("/");
    const keys = ["", ...names.slice(0, -1).map((_, at) => names.slice(0, at + 1).join("/"))];
    const found = await this.atKeys(filesSpaceId, keys);
    return found.toSorted((one, other) => one.pathKey.length - other.pathKey.length);
  }

  async replaceFolder(
    filesSpaceId: string,
    folderId: string,
    given: readonly EntryToKeep[],
    seen?: ReadonlySet<string>,
  ): Promise<void> {
    await this.database.transaction(async (transaction) => {
      // Two reads of one folder take turns, so each sees the entries the other added.
      await transaction
        .select({ id: filesSpaceEntries.id })
        .from(filesSpaceEntries)
        .where(eq(filesSpaceEntries.id, folderId))
        .for("update");
      const heldNow = await transaction
        .select({ id: filesSpaceEntries.id, pathKey: filesSpaceEntries.pathKey })
        .from(filesSpaceEntries)
        .where(
          and(
            eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
            eq(filesSpaceEntries.parentId, folderId),
          ),
        );
      const { held, children } = racedMovesLeftOut(heldNow, given, seen);
      const kept = new Map(children.map((child) => [child.id, child]));
      for (const gone of held.filter(({ id }) => !kept.has(id))) {
        await transaction
          .delete(filesSpaceEntries)
          .where(and(eq(filesSpaceEntries.filesSpaceId, filesSpaceId), atOrBelow(gone.pathKey)));
      }
      // A key that changes (names that clash by case, written outside The Office) moves its
      // descendants' keys with it, through a key of its own first, so two keys swapping never
      // meet in the unique index.
      const moved = held.flatMap(({ id, pathKey }) => {
        const child = kept.get(id);
        return child !== undefined && child.pathKey !== pathKey
          ? [{ id, from: pathKey, to: child.pathKey }]
          : [];
      });
      for (const { id, from } of moved) {
        await moveKeys(transaction, filesSpaceId, from, `\u0002${id}`);
      }
      for (const { id, to } of moved) {
        await moveKeys(transaction, filesSpaceId, `\u0002${id}`, to);
      }
      for (let start = 0; start < children.length; start += ROWS_PER_BATCH) {
        await transaction
          .insert(filesSpaceEntries)
          .values(children.slice(start, start + ROWS_PER_BATCH).map(rowOf))
          .onConflictDoUpdate({
            target: filesSpaceEntries.id,
            set: {
              parentId: sql`excluded.parent_id`,
              path: sql`excluded.path`,
              name: sql`excluded.name`,
              kind: sql`excluded.kind`,
              size: sql`excluded.size`,
              modifiedAt: sql`excluded.modified_at`,
              changeTag: sql`excluded.change_tag`,
              mediaType: sql`excluded.media_type`,
              text: sql`excluded.text`,
              nameProblems: sql`excluded.name_problems`,
              pathKey: sql`excluded.path_key`,
            },
          });
      }
    });
  }

  async place(entry: PlacedEntry): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [held] = await transaction
        .select({
          filesSpaceId: filesSpaceEntries.filesSpaceId,
          path: filesSpaceEntries.path,
          pathKey: filesSpaceEntries.pathKey,
        })
        .from(filesSpaceEntries)
        .where(eq(filesSpaceEntries.id, entry.id));
      const inPlace = held?.filesSpaceId === entry.filesSpaceId && held.pathKey === entry.pathKey;
      if (!inPlace) {
        await transaction
          .delete(filesSpaceEntries)
          .where(
            and(eq(filesSpaceEntries.filesSpaceId, entry.filesSpaceId), atOrBelow(entry.pathKey)),
          );
      }
      if (held === undefined) {
        await transaction.insert(filesSpaceEntries).values({
          ...entry,
          size: 0,
          nameProblems: [],
        });
        return;
      }
      await transaction
        .update(filesSpaceEntries)
        .set({
          filesSpaceId: entry.filesSpaceId,
          pathKey: sql`${entry.pathKey}::text || substr(${filesSpaceEntries.pathKey}, length(${held.pathKey}::text) + 1)`,
          path: sql`${entry.path}::text || substr(${filesSpaceEntries.path}, length(${held.path}::text) + 1)`,
        })
        .where(and(eq(filesSpaceEntries.filesSpaceId, held.filesSpaceId), atOrBelow(held.pathKey)));
      await transaction
        .update(filesSpaceEntries)
        .set({ parentId: entry.parentId, name: entry.name, changeTag: null })
        .where(eq(filesSpaceEntries.id, entry.id));
    });
  }

  async removeSubtree(filesSpaceId: string, id: string): Promise<void> {
    const entry = await this.entry(filesSpaceId, id);
    if (entry === undefined) return;
    await this.database
      .delete(filesSpaceEntries)
      .where(and(eq(filesSpaceEntries.filesSpaceId, filesSpaceId), atOrBelow(entry.pathKey)));
  }

  async search(
    words: readonly string[],
    filesSpaceId: string | undefined,
    limit: number,
  ): Promise<IndexedEntry[]> {
    if (words.length === 0) return [];
    const query = prefixQuery(words);
    const rows = await this.database
      .select(listedColumns)
      .from(filesSpaceEntries)
      .where(
        and(
          sql`${nameVector} @@ ${query}`,
          filesSpaceId === undefined ? undefined : eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
        ),
      )
      .orderBy(
        desc(sql`ts_rank(${nameVector}, ${query})`),
        asc(sql`length(${filesSpaceEntries.name})`),
        asc(filesSpaceEntries.name),
        asc(filesSpaceEntries.id),
      )
      .limit(limit);
    return rows.map(entryOf);
  }

  private async listed(where: SQL | undefined): Promise<IndexedEntry[]> {
    const rows = await this.database.select(listedColumns).from(filesSpaceEntries).where(where);
    return rows.map(entryOf);
  }
}

/**
 * Every word as the start of a word, all of them required. The words are letters and digits only
 * (`nameSearchWords`), so none is read as the query syntax's operators. Files' own copy of Work's
 * query, as the two modules never import each other.
 */
interface HeldChild {
  readonly id: string;
  readonly pathKey: string;
}

/**
 * The folder's entries and the given ones a listing judged against `seen` may change: an entry
 * moved in since is left as it is (and a new one at its key left out), and one moved out since
 * isn't put back. With no `seen`, all of them.
 */
function racedMovesLeftOut(
  heldNow: readonly HeldChild[],
  given: readonly EntryToKeep[],
  seen: ReadonlySet<string> | undefined,
): { readonly held: readonly HeldChild[]; readonly children: readonly EntryToKeep[] } {
  if (seen === undefined) return { held: heldNow, children: given };
  const stillHeld = new Set(heldNow.map(({ id }) => id));
  const movedInKeys = new Set(heldNow.filter(({ id }) => !seen.has(id)).map((row) => row.pathKey));
  return {
    held: heldNow.filter(({ id }) => seen.has(id)),
    children: given.filter(({ id, pathKey }) =>
      seen.has(id) ? stillHeld.has(id) : !movedInKeys.has(pathKey),
    ),
  };
}

function prefixQuery(words: readonly string[]): SQL {
  return sql`to_tsquery('simple', ${words.map((word) => `${word}:*`).join(" & ")})`;
}

/** The entry at this key and every one below it. */
function atOrBelow(pathKey: string): SQL {
  return sql`(${filesSpaceEntries.pathKey} = ${pathKey}
    or left(${filesSpaceEntries.pathKey}, length(${pathKey}::text) + 1) = ${pathKey}::text || '/')`;
}

/** Changes the start of the keys at and below `from` to `to`. */
async function moveKeys(
  transaction: Transaction,
  filesSpaceId: string,
  from: string,
  to: string,
): Promise<void> {
  await transaction
    .update(filesSpaceEntries)
    .set({
      pathKey: sql`${to}::text || substr(${filesSpaceEntries.pathKey}, length(${from}::text) + 1)`,
    })
    .where(and(eq(filesSpaceEntries.filesSpaceId, filesSpaceId), atOrBelow(from)));
}

function rowOf(entry: EntryToKeep): typeof filesSpaceEntries.$inferInsert {
  return {
    id: entry.id,
    filesSpaceId: entry.filesSpaceId,
    parentId: entry.parentId,
    path: entry.path,
    name: entry.name,
    kind: entry.kind,
    size: entry.size,
    modifiedAt: entry.modifiedAt,
    changeTag: entry.changeTag,
    mediaType: entry.mediaType,
    text: entry.text,
    nameProblems: entry.nameProblems,
    pathKey: entry.pathKey,
  };
}

function entryOf(row: Row): IndexedEntry {
  return {
    id: row.id,
    filesSpaceId: row.filesSpaceId,
    parentId: row.parentId,
    name: row.name,
    path: row.path,
    kind: row.kind,
    size: row.size,
    modifiedAt: row.modifiedAt,
    changeTag: row.changeTag,
    mediaType: row.mediaType,
    text: row.text,
    nameProblems: row.nameProblems,
    itemCount: row.itemCount,
    pathKey: row.pathKey,
  };
}
