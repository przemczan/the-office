import type { FilesSpaceCopyRecord, CopyToStart, CopyEnd } from "../domain/files-space-copy.js";
import type { HistoryEntryToKeep } from "../domain/history-entry.js";
import type { StorageCredentials } from "../domain/storage-credential.js";

/** A file's change tag on the new storage, written into the index as the copy switches. */
export interface ChangeTagCopied {
  readonly entryId: string;
  readonly changeTag: string | null;
  readonly modifiedAt: Date | null;
}

/**
 * The copies of Files spaces to a new storage (spec §2.17, "The copy"), each with the new place's
 * settings, and its credentials kept as the Files space's `new` ones until it ends. One copy of a
 * Files space runs at a time.
 */
export abstract class FilesSpaceCopyRepository {
  /** Keeps a copy starting, with the new place's credentials as `new` ones, in one transaction. */
  abstract start(copy: CopyToStart, credentials: StorageCredentials): Promise<void>;

  /** How far a copy running has gone, of the whole. */
  abstract progressed(
    id: string,
    files: { readonly done: number; readonly total: number },
    bytes: { readonly done: number; readonly total: number },
  ): Promise<void>;

  /** The newest copy of each of these Files spaces, running or ended, by Files space id. */
  abstract newest(
    filesSpaceIds: readonly string[],
  ): Promise<ReadonlyMap<string, FilesSpaceCopyRecord>>;

  /** Every copy still running, as The Office starts. */
  abstract running(): Promise<readonly FilesSpaceCopyRecord[]>;

  /** Ends a copy that didn't switch, with its error, and forgets the new place's credentials. */
  abstract end(id: string, end: CopyEnd): Promise<void>;

  /**
   * The switch (spec §2.17, "The copy"), in one transaction: the Files space's settings and root
   * folder become the new place's, its `new` credentials its `current` ones, the index takes the
   * new change tags, the copy is marked switched, and its History entry is added.
   */
  abstract switchTo(
    copy: FilesSpaceCopyRecord,
    changeTags: readonly ChangeTagCopied[],
    history: HistoryEntryToKeep,
    at: Date,
  ): Promise<void>;
}
