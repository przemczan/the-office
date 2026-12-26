import type { FileCounts } from "./background-run.js";
import type { UserMention } from "./shelf-tool.js";

/** Where a tool's folder is in a move to another tools' folder; `left` stayed where it was. */
export type FolderMoveState = "waiting" | "moving" | "moved" | "left";

/** A path in a Files space, from its root. */
export interface FilesSpacePlace {
  readonly filesSpaceId: string;
  readonly path: string;
}

/** Where a folder being moved comes from and lands, for a restart to settle. */
export interface FolderLanding {
  readonly from: FilesSpacePlace;
  readonly to: FilesSpacePlace;
}

/** A tool's own folder as the tool shelf keeps it (spec §2.19.1, "Files"). */
export interface ToolFolder {
  readonly toolId: string;
  readonly filesSpaceId: string;
  readonly folderId: string;
  /** The tool's name it was last named after, so only a new name of the tool renames it. */
  readonly namedAfter: string;
  /** Null outside a move. */
  readonly move: {
    readonly state: FolderMoveState;
    /** Why it was left. */
    readonly why: string | null;
    readonly landing: FolderLanding | null;
  } | null;
}

/** What a move left somewhere and couldn't remove, to be removed later. */
export interface FolderLeftover extends FilesSpacePlace {
  readonly id: string;
  readonly toolName: string;
  readonly error: string;
  readonly at: Date;
}

/** What an open tool changed in its folder, each change within an hour of the last. */
export interface ToolFilesEntry {
  readonly id: string;
  readonly toolId: string;
  readonly version: number;
  readonly openedBy: UserMention;
  /** The last time. */
  readonly at: Date;
  readonly firstAt: Date;
  readonly files: FileCounts;
}

/** What an open tool changed at one time. */
export interface ToolFileChange {
  readonly toolId: string;
  readonly version: number;
  readonly openedBy: UserMention;
  readonly at: Date;
  readonly change: keyof FileCounts;
}

/** Whether the move to another tools' folder still goes on. */
export function isUnderWay(folders: readonly Pick<ToolFolder, "move">[]): boolean {
  return folders.some(({ move }) => move?.state === "waiting" || move?.state === "moving");
}

/** Whether the last move, under way or ended, isn't done with every folder. */
export function isMoveOpen(folders: readonly Pick<ToolFolder, "move">[]): boolean {
  return isUnderWay(folders) || folders.some(({ move }) => move?.state === "left");
}
