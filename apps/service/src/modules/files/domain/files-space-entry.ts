import type { EntryKind, NameProblem } from "./files-space-records.js";

/**
 * A file or folder in the index (spec §2.17, "The index"): a cache of the storage, which stays the
 * truth. The root folder is an entry too, with an empty name and path and no parent.
 */
export interface FilesSpaceEntry {
  readonly id: string;
  readonly filesSpaceId: string;
  /** Null for the root folder. */
  readonly parentId: string | null;
  readonly name: string;
  /** From the root, `/`-separated, with no leading `/`; empty for the root folder. */
  readonly path: string;
  readonly kind: EntryKind;
  /** In bytes; 0 for a folder. */
  readonly size: number;
  readonly modifiedAt: Date | null;
  /** What tells The Office a file changed; null for a folder. */
  readonly changeTag: string | null;
  /** Null for a folder. */
  readonly mediaType: string | null;
  /** Whether a file is a text file, judged as an Attachment is; null for a folder. */
  readonly text: boolean | null;
  readonly nameProblems: readonly NameProblem[];
}

/** An entry as a listing shows it: a folder with how many files and folders it holds. */
export interface ListedEntry extends FilesSpaceEntry {
  /** Null for a file. */
  readonly itemCount: number | null;
}
