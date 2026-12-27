import type { UserMention } from "../domain/shelf-tool.js";
import type { ToolFileEntry, ToolFileRead } from "../domain/tool-file.js";
import type { FilesSpacePlace, FolderLanding } from "../domain/tool-folder.js";

/** For whom The Office changes something: a tool, or a user by their own act in Settings. */
export type FolderChanger =
  | { readonly kind: "tool"; readonly id: string; readonly name: string }
  | { readonly kind: "user"; readonly user: UserMention };

/** A folder of a Files space, by its id. */
export interface FolderPlace {
  readonly filesSpaceId: string;
  readonly folderId: string;
}

/** A tool's folder where it is now. */
export interface StoredFolder extends FolderPlace {
  /** From the Files space's root. */
  readonly path: string;
}

/** How much a tool's folder holds, and how much of its the bin still does. */
export interface FolderSize {
  readonly files: number;
  readonly bytes: number;
  readonly binBytes: number;
}

/** How a Files space stands. */
export interface FilesSpaceStanding {
  readonly id: string;
  readonly name: string;
  readonly unreachable: { readonly error: string; readonly since: Date } | null;
  readonly lastAnsweredAt: Date | null;
  readonly isBeingCopied: boolean;
}

export interface FolderRename {
  readonly folderId: string;
  readonly name: string;
  /** Awaited before anything is written, so a restart can settle it. */
  readonly landing: (landing: FolderLanding) => Promise<void>;
}

export interface FolderMove extends Omit<FolderRename, "name"> {
  readonly to: FolderPlace;
  readonly signal: AbortSignal;
}

/** How a folder's move ended; one that stayed is whole where it was. */
export type FolderMoved = {
  /** What couldn't be removed where it was, or of the copy. */
  readonly leftBehind: (FilesSpacePlace & { readonly error: string }) | null;
} & (
  | { readonly state: "moved"; readonly filesSpaceId: string }
  | {
      readonly state: "stayed";
      readonly why: string;
      /** Whether a storage stopped answering. */
      readonly unreachable: boolean;
    }
);

/**
 * The tools' own folders in the Files spaces, each by its id and paths below it. What a tool's call
 * needs throws `ToolCallRefused` in words for the user, naming paths below the folder alone; what a
 * user does throws `ShelfToolRefused` with the Files spaces' own reasons.
 */
export abstract class ToolFileStore {
  /** Tells the Files spaces which folders are the tools' own, so none is ever put into another. */
  abstract knowToolFolders(ids: () => Promise<readonly string[]>): void;
  /** Where The Office last knew it; undefined once its place is forgotten. */
  abstract locate(folderId: string): Promise<StoredFolder | undefined>;
  /** Looks for it on its storage; refused as a user's act while that doesn't answer. */
  abstract isGone(folderId: string): Promise<boolean>;
  /** The same as it was last seen, for a list: only one that was gone is looked for again. */
  abstract isKnownGone(folderId: string): Promise<boolean>;
  /** Makes a folder named after the tool, or by the next free name. */
  abstract make(place: FolderPlace, name: string, by: FolderChanger): Promise<StoredFolder>;
  /** Renames it, by the next free name; ends as a move does. */
  abstract rename(rename: FolderRename, by: FolderChanger): Promise<FolderMoved>;
  abstract size(folderId: string): Promise<FolderSize>;
  abstract entry(folderId: string, path: string): Promise<ToolFileEntry | undefined>;

  /** Null when there is no folder at the path. */
  abstract list(
    folderId: string,
    path: string,
    after: string | undefined,
  ): Promise<{ readonly entries: readonly ToolFileEntry[]; readonly next: string | null } | null>;
  /** Null when there is no file at the path. */
  abstract read(
    folderId: string,
    path: string,
    range: { readonly from: number; readonly to: number | undefined },
  ): Promise<ToolFileRead | null>;
  abstract write(
    folderId: string,
    path: string,
    content: Uint8Array,
    changeTag: string | null,
    by: FolderChanger,
  ): Promise<{ readonly changeTag: string }>;
  abstract makeFolder(folderId: string, path: string, by: FolderChanger): Promise<void>;
  abstract move(
    folderId: string,
    path: string,
    toPath: string,
    changeTag: string | null,
    by: FolderChanger,
  ): Promise<{ readonly changeTag: string | null }>;
  /** False when nothing was there. */
  abstract delete(
    folderId: string,
    path: string,
    changeTag: string | null,
    by: FolderChanger,
  ): Promise<boolean>;

  abstract moveWhole(move: FolderMove, by: FolderChanger): Promise<FolderMoved>;
  /** Ends a `moveWhole` or a `rename` The Office stopped in. */
  abstract settleMove(
    folderId: string,
    landing: FolderLanding,
    by: FolderChanger,
  ): Promise<FolderMoved>;
  /** Tries again to remove what a move left; null once it is gone, else why it isn't. */
  abstract removeLeftBehind(left: FilesSpacePlace, by: FolderChanger): Promise<string | null>;
  /** Asks each storage now, and refuses with the error of the first that doesn't answer. */
  abstract refuseUnlessAnswering(filesSpaceIds: readonly string[]): Promise<void>;
  abstract filesSpaces(): Promise<readonly FilesSpaceStanding[]>;
}
