import type { AskedBy, BinReason, EntryKind, FilesSpaceAuthor } from "./files-space-records.js";
import { OFFICE_BIN_FOLDER } from "./office-folder.js";

// The bin (spec §2.17, "The bin" and "Versions"): each thing deleted or replaced lies in
// `.office/bin/<bin item id>/<its name>`, under its entry's id, which a file's versions share.

/** A file or folder below a deleted folder, by its path from that folder, so a restore keeps its id. */
export interface EntryBelow {
  readonly id: string;
  /** From the deleted folder, `/`-separated. */
  readonly path: string;
  readonly kind: EntryKind;
  /** In bytes, 0 for a folder; undefined on an item an earlier release put in the bin. */
  readonly size?: number;
}

/** Something in the bin, or deleted from it for good. */
export interface BinItem {
  readonly id: string;
  /** The entry's id it keeps, and gets back when restored; a file's versions share it. */
  readonly entryId: string;
  readonly filesSpaceId: string;
  readonly kind: EntryKind;
  readonly name: string;
  /** The path it is restored to. */
  readonly wasAt: string;
  /** Where it lies in `.office/bin/`, from the root. */
  readonly binPath: string;
  /** A file's; 0 for a folder, whose files are in `entriesBelow`. */
  readonly size: number;
  readonly reason: BinReason;
  readonly deletedBy: FilesSpaceAuthor;
  /** The work an Agent deleted or replaced it for; null for a user's own, or one kept before it was. */
  readonly deletedFor: AskedBy | null;
  readonly deletedAt: Date;
  readonly deleteForGoodAt: Date;
  /** Null while it is in the bin. */
  readonly deletedForGoodAt: Date | null;
  /** A deleted folder's files and folders, each by its id; none for a file. */
  readonly entriesBelow: readonly EntryBelow[];
}

/** Where a bin item lies, from the root: its own folder, its name inside. */
export function binPathOf(binItemId: string, name: string): string {
  return `${binFolderOf(binItemId)}/${name}`;
}

/** A bin item's own folder in `.office/bin/`, which keeps two items of one name apart. */
export function binFolderOf(binItemId: string): string {
  return `${OFFICE_BIN_FOLDER}/${binItemId}`;
}

/** When something put in the bin at `deletedAt` is deleted for good, by the Bin period. */
export function deleteForGoodAt(deletedAt: Date, binPeriodDays: number): Date {
  return new Date(deletedAt.getTime() + binPeriodDays * 24 * 60 * 60 * 1000);
}
