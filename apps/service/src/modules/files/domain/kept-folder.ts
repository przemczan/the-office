import type { EntryKind } from "./files-space-records.js";

/**
 * A folder another module keeps files in, such as a tool's (spec §2.19.1, "Files"), known by its
 * entry's id so it follows the folder.
 */
export interface KeptFolder {
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly folderId: string;
  readonly name: string;
  /** From the Files space's root. */
  readonly path: string;
}

/** How much a folder holds, by the index. */
export interface KeptFolderSize {
  readonly files: number;
  readonly bytes: number;
  /** What the bin still holds of what was in it. */
  readonly binBytes: number;
}

/** A file or folder in a kept folder, by its path below it. */
export interface KeptEntry {
  readonly entryId: string;
  readonly path: string;
  readonly name: string;
  readonly kind: EntryKind;
  /** 0 for a folder. */
  readonly size: number;
  readonly modifiedAt: Date | null;
  /** Null for a folder. */
  readonly changeTag: string | null;
}

export interface KeptEntriesPage {
  readonly entries: readonly KeptEntry[];
  readonly next: string | null;
}

/** A file's bytes from `from` to before `to`, with the whole file's size. */
export interface KeptFileRead {
  readonly bytes: Uint8Array;
  readonly size: number;
  readonly changeTag: string;
}

/** The kept folder itself is no longer there, never said of a path inside it. */
export class KeptFolderGone extends Error {
  constructor(readonly folderId: string) {
    super(`The folder "${folderId}" is gone.`);
    this.name = "KeptFolderGone";
  }
}

/** A path in a Files space, from its root. */
export interface FilesSpacePath {
  readonly filesSpaceId: string;
  readonly path: string;
}

/** Something a move left behind that couldn't be removed, with its storage's error. */
export interface LeftBehind extends FilesSpacePath {
  readonly error: string;
}

/**
 * How a kept folder's move ended. `stayed`: it is whole where it was, and goes on working there.
 * `leftBehind`: the source of one that moved, or the part of a copy of one that stayed.
 */
export type KeptFolderMoved =
  | { readonly state: "moved"; readonly folder: KeptFolder; readonly leftBehind: LeftBehind | null }
  | {
      readonly state: "stayed";
      readonly why: string;
      /** Whether a storage stopped answering, which ends the moves after it too. */
      readonly unreachable: boolean;
      readonly leftBehind: LeftBehind | null;
    };
