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

/** Where a folder's page goes on: after this entry, folders first, then by key. */
export interface FolderPageCursor {
  readonly kind: EntryKind;
  readonly pathKey: string;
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
   */
  abstract replaceFolder(
    filesSpaceId: string,
    folderId: string,
    children: readonly EntryToKeep[],
  ): Promise<void>;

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
