import type { FilesSpaceOnClash } from "@the-office/contracts";
import { createContext, useContext } from "react";
import type { ClashChoice, ClashWrite } from "./files-space-words.ts";

// What the shell's Files space progress offers every page (spec screens/files-spaces.md, "Uploading",
// "A name already there", "Progress panel"): uploads in parts, moves and copies tracked in the
// progress panel, and the one "A name already there" window. `FilesSpaceProgressProvider` gives it.

/** Where an upload goes: a folder of a Files space, null for its root. */
export interface UploadTarget {
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly folderId: string | null;
  /** The folder's name as words show it: the Files space's name for its root. */
  readonly folderName: string;
}

/**
 * A file to upload; `relativePath` keeps the folders above it inside an uploaded folder
 * ("Photos/2026/a.jpg"), and is the file's name alone for a file picked by itself.
 */
export interface FileToUpload {
  readonly file: File;
  readonly relativePath: string;
}

/** A move or a copy the progress panel shows, with the id its events name it by. */
export interface TrackedTransfer {
  readonly transferId: string;
  /** Marks it Moved or Copied, or Skipped. */
  finish(outcome: "done" | "skipped"): void;
  /** Marks it failed with the service's words. */
  fail(reason: string): void;
}

export interface TransferToTrack {
  readonly kind: "move" | "copy";
  readonly filesSpaceId: string;
  readonly name: string;
  readonly entryKind: "file" | "folder";
  readonly toFolderName: string;
}

/** A clash to ask about: the name, the folder it is already in, and how many more wait after it. */
export interface Clash {
  readonly name: string;
  /** What the new one is, as Keep both numbers a folder's name at its end; a file when left out. */
  readonly entryKind?: "file" | "folder";
  readonly folderName: string;
  readonly write: ClashWrite;
  readonly moreCount: number;
}

/** The answer to a clash: the choice and whether it holds for the rest; null when closed. */
export type ClashAnswer = {
  readonly choice: ClashChoice;
  readonly forTheRest: boolean;
} | null;

export interface FilesSpaceProgress {
  /** Queues the files; each is refused, asked about or uploaded in parts as its turn comes. */
  upload(files: readonly FileToUpload[], target: UploadTarget): void;
  /** Shows a move or copy in the progress panel until it is finished or fails. */
  trackTransfer(transfer: TransferToTrack): TrackedTransfer;
  /**
   * Opens "A name already there" and answers once the user chooses or closes it; aborting `signal`
   * closes it, answering null.
   */
  askClash(clash: Clash, signal?: AbortSignal): Promise<ClashAnswer>;
}

export const FilesSpaceProgressContext = createContext<FilesSpaceProgress | undefined>(undefined);

export function useFilesSpaceProgress(): FilesSpaceProgress {
  const progress = useContext(FilesSpaceProgressContext);
  if (progress === undefined) {
    throw new Error("useFilesSpaceProgress needs a FilesSpaceProgressProvider.");
  }
  return progress;
}

/** A clash choice as a write's `onClash` sends it. */
export function onClashOf(choice: ClashChoice): Exclude<FilesSpaceOnClash, "ask"> {
  return choice;
}
