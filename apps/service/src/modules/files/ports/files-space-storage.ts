import type { Readable } from "node:stream";
import type { EntryKind } from "../domain/files-space-records.js";

// The storage port (spec §2.17, "The storage port"): the one interface the Files space's code uses
// for every storage, an adapter per kind behind it. `files-space-storage.contract.ts` is the suite
// every adapter passes.

/**
 * One file or folder a listing found. A name the storage holds as bytes that aren't valid UTF-8
 * comes as near as it can be read, `notUtf8` set; the adapter reads the same name back from it.
 */
export interface StorageListing {
  readonly name: string;
  readonly kind: EntryKind;
  /** In bytes; 0 for a folder. */
  readonly size: number;
  /** Null where the storage keeps none. */
  readonly modifiedAt: Date | null;
  readonly notUtf8: boolean;
}

/** One page of a folder's listing, in no particular order; `cursor` reads on, null on the last. */
export interface StorageListPage {
  readonly entries: readonly StorageListing[];
  readonly cursor: string | null;
}

/** What a path is, as Stat finds it. */
export interface StorageStat {
  readonly kind: EntryKind;
  /** In bytes; 0 for a folder. */
  readonly size: number;
  readonly modifiedAt: Date | null;
  /** What changes whenever the file does (an S3 ETag, a size and modified time); null for a folder. */
  readonly changeTag: string | null;
}

/** Bytes `start` to `end`, both included, as an HTTP `Range` names them. */
export interface ByteRange {
  readonly start: number;
  readonly end: number;
}

/** Whether a write completes only while its name is free, or replaces the file there. */
export type WriteMode = "if-free" | "replace";

export interface WriteStart {
  readonly mode: WriteMode;
  /** The whole file's size, in bytes. */
  readonly size: number;
  /** Every part's size but the last, which is smaller or the same. */
  readonly partSize: number;
}

/**
 * What an adapter needs to go on with a write in parts, from any process and after a restart:
 * plain text by key, which the unfinished upload's row keeps as it is.
 */
export type WriteToken = Readonly<Record<string, string>>;

/** How far a long move or copy has gone. */
export interface TransferProgress {
  readonly files: { readonly done: number; readonly total: number };
  readonly bytes: { readonly done: number; readonly total: number };
}

export type OnTransferProgress = (progress: TransferProgress) => void;

/** The free space the storage reports for the root folder, in bytes, or none. */
export type SpaceLeft = number | "not-reported";

/**
 * A Files space's storage, opened on its root folder. Paths are relative to the root,
 * `/`-separated, with no leading `/`; the empty path is the root. An adapter refuses `..` and an
 * absolute path as refused by the storage (`refused-by-the-storage`), never reaches outside the
 * root, and answers every failure as a `StorageFailure`.
 * The name rule, the bin, a name already there and the case-insensitive name check are The
 * Office's own, above the port.
 */
export abstract class FilesSpaceStorage {
  /** One page of a folder's files and folders. */
  abstract list(path: string, cursor?: string): Promise<StorageListPage>;

  /** What is at a path; undefined when nothing is. */
  abstract stat(path: string): Promise<StorageStat | undefined>;

  /** A file, whole or one byte range, as a stream. */
  abstract read(path: string, range?: ByteRange): Promise<Readable>;

  /** Begins a write in parts; nothing shows at `path` until it completes. */
  abstract beginWrite(path: string, start: WriteStart): Promise<WriteToken>;

  /**
   * Writes part `partNumber` (from 1), answering the token to keep for the next call; a part sent
   * again replaces what was sent before. A part holding other than its size (`partSize`, the last
   * one what is left) is refused by the storage, to be sent again.
   */
  abstract writePart(token: WriteToken, partNumber: number, part: Readable): Promise<WriteToken>;

  /**
   * Puts the written file in place: if-free fails as already there when the name is taken by then;
   * replace puts it over the file there. `path`, when given, is where it goes instead of the path
   * the write began at: an upload's Keep both answered only as it completes lands at a numbered name.
   */
  abstract completeWrite(token: WriteToken, path?: string): Promise<void>;

  /** Drops an unfinished write's parts. */
  abstract abortWrite(token: WriteToken): Promise<void>;

  /** Makes one folder; its parent is there already. */
  abstract makeFolder(path: string): Promise<void>;

  /** Moves a file or a folder within the storage, to a name that is free. */
  abstract move(from: string, to: string, onProgress?: OnTransferProgress): Promise<void>;

  /** Copies a file or a folder within the storage, to a name that is free. */
  abstract copy(from: string, to: string, onProgress?: OnTransferProgress): Promise<void>;

  /** Deletes a file, or a folder whole, for good. */
  abstract delete(path: string): Promise<void>;

  /** The free space for the root folder, where the storage reports it. */
  abstract spaceLeft(): Promise<SpaceLeft>;
}
