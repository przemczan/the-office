import type { CopyState, FilesSpaceAuthor, StorageSettings } from "./files-space-records.js";

/** A count done of the whole: files or bytes. */
export interface CopyCount {
  readonly done: number;
  readonly total: number;
}

/** The new place a copy goes to: its plain settings and root folder. */
export interface CopyPlace {
  readonly settings: StorageSettings;
  readonly rootFolder: string | null;
}

/** A copy of a Files space to a new storage (spec §2.17, "The copy"). */
export interface FilesSpaceCopyRecord {
  readonly id: string;
  readonly filesSpaceId: string;
  readonly to: CopyPlace;
  readonly state: CopyState;
  readonly files: CopyCount;
  readonly bytes: CopyCount;
  /** The error a failed copy ended with, its credentials hidden; "Cancelled by you." when cancelled. */
  readonly error: string | null;
  readonly startedBy: FilesSpaceAuthor;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
}

/** A copy as it starts, before it knows its whole. */
export interface CopyToStart {
  readonly id: string;
  readonly filesSpaceId: string;
  readonly to: CopyPlace;
  readonly startedBy: FilesSpaceAuthor;
  readonly startedAt: Date;
}

/** How a copy that didn't switch ended. */
export interface CopyEnd {
  readonly state: "failed" | "cancelled";
  readonly error: string;
  readonly at: Date;
}

/** A cancelled copy's error (spec §2.17, "The copy"). */
export const COPY_CANCELLED_ERROR = "Cancelled by you.";

/** A copy cut by The Office stopping (spec §2.17, "The copy"). */
export const COPY_CUT_BY_RESTART_ERROR =
  "The Office stopped during the copy; the Files space stays on its old storage.";

export function isRunning(copy: FilesSpaceCopyRecord): boolean {
  return copy.endedAt === null;
}
