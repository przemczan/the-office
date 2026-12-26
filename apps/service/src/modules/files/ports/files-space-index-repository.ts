import type { FilesSpaceEntry, ListedEntry } from "../domain/files-space-entry.js";
import type { EntryKind } from "../domain/files-space-records.js";

/**
 * An entry as the index keeps it: with its key, the path as names are compared (`pathKey`), or
 * for a name that clashes by case with a sibling a key of its own (`childKeys`).
 */
export interface IndexedEntry extends ListedEntry {
  readonly pathKey: string;
}

/** An entry to keep in the index, its id the one it keeps or a new one. */
export interface EntryToKeep extends FilesSpaceEntry {
  readonly pathKey: string;
}

/** An entry's new place, by the id it keeps. */
export interface PlacedEntry {
  readonly id: string;
  readonly filesSpaceId: string;
  readonly parentId: string;
  readonly name: string;
  readonly path: string;
  readonly pathKey: string;
  readonly kind: EntryKind;
}

/** Where a folder's page goes on: after this entry, folders first, then by key. */
export interface FolderPageCursor {
  readonly kind: EntryKind;
  readonly pathKey: string;
}

export interface FolderTotals {
  readonly files: number;
  readonly bytes: number;
}

export interface IndexFolderPage {
  readonly entries: readonly IndexedEntry[];
  /** The last entry's place when another page follows; undefined on the last page. */
  readonly next: FolderPageCursor | undefined;
}

/**
 * The index of the Files spaces (spec §2.17, "The index"): a cache of their storage, the storage
 * staying the truth. Entries are read with their item counts.
 */
export abstract class FilesSpaceIndexRepository {
  /** The root folder's entry; undefined before the Files space was first read. */
  abstract root(filesSpaceId: string): Promise<IndexedEntry | undefined>;

  /** Keeps the root folder's entry under `id`, unless it has one already; answers the one kept. */
  abstract keepRoot(filesSpaceId: string, id: string): Promise<IndexedEntry>;

  abstract entry(filesSpaceId: string, id: string): Promise<IndexedEntry | undefined>;

  /** An entry by its id in whichever Files space holds it: a move keeps its id across them. */
  abstract entryAnywhere(id: string): Promise<IndexedEntry | undefined>;

  /** The entries of these ids in whichever Files spaces hold them, in no order; none for an id not held. */
  abstract entriesAnywhere(ids: readonly string[]): Promise<IndexedEntry[]>;

  /** The ids of every file and folder below an entry now, in no order; none for a file. */
  abstract idsBelow(filesSpaceId: string, id: string): Promise<string[]>;

  /** How many files are below a folder now, and how much they hold. */
  abstract totalsBelow(filesSpaceId: string, folderId: string): Promise<FolderTotals>;

  /** The ids of the folders at and below a folder that hold nothing in the index, in no order. */
  abstract emptyFolders(filesSpaceId: string, folderId: string): Promise<string[]>;

  /** The entries at these keys, in no order. */
  abstract atKeys(filesSpaceId: string, pathKeys: readonly string[]): Promise<IndexedEntry[]>;

  /** Every entry a folder holds, in no order. */
  abstract children(filesSpaceId: string, folderId: string): Promise<IndexedEntry[]>;

  /**
   * One page of a folder's entries, folders first, each part by key (names as the name rule
   * compares them, code point by code point), `limit` at most, after `after`.
   */
  abstract folderPage(
    filesSpaceId: string,
    folderId: string,
    after: FolderPageCursor | undefined,
    limit: number,
  ): Promise<IndexFolderPage>;

  /** The folders from the root down to the entry's parent; none for the root. */
  abstract ancestors(filesSpaceId: string, id: string): Promise<IndexedEntry[]>;

  /**
   * Makes the folder's entries the ones given, in batches: an entry kept by its id is written
   * over (a key it changes moves its descendants' keys with it), a new one added, and one the
   * folder held that isn't given is deleted with everything below it.
   *
   * `seen` are the ids of the folder's entries the listing was judged against (every entry it holds
   * when left out): an entry moved into the folder since is neither deleted nor written over, and
   * one moved out of it since isn't put back, so a listing that raced a move never undoes it.
   */
  abstract replaceFolder(
    filesSpaceId: string,
    folderId: string,
    children: readonly EntryToKeep[],
    seen?: ReadonlySet<string>,
  ): Promise<void>;

  /**
   * Puts an entry The Office moved, restored or made at its new place under the id it keeps, before
   * its folder is read again (which keeps ids by name). An id the index holds moves with everything
   * below it, to another Files space too; whatever else held the key goes, with all below it. An id
   * it doesn't hold is added as a stub the folder's next read fills in. Its change tag is forgotten,
   * so that read takes the storage's, even of a file of the same size written in the same second.
   */
  abstract place(entry: PlacedEntry): Promise<void>;

  /** Deletes an entry and everything below it. */
  abstract removeSubtree(filesSpaceId: string, id: string): Promise<void>;

  /**
   * Files and folders whose name holds every word as the start of one of its words, in one Files
   * space or all of them, best first (rank, then the shorter name), `limit` at most.
   */
  abstract search(
    words: readonly string[],
    filesSpaceId: string | undefined,
    limit: number,
  ): Promise<IndexedEntry[]>;
}
