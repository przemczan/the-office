import type { ShelfTool } from "../domain/shelf-tool.js";
import type { FolderLeftover, ToolFolder } from "../domain/tool-folder.js";

/** A tool with its folder, a removed one too. */
export interface FolderOfTool {
  readonly tool: ShelfTool;
  readonly folder: ToolFolder;
}

/** The tools' own folders, and what moves of them left behind (spec §2.19.1, "Files"). */
export abstract class ToolFolderRepository {
  /** By the tools' names. */
  abstract all(): Promise<readonly FolderOfTool[]>;
  abstract find(toolId: string): Promise<ToolFolder | undefined>;
  /** In place of the folder the tool had. */
  abstract save(folder: ToolFolder): Promise<void>;
  /** Changes it while it is still the tool's; what is left out stays. */
  abstract change(
    folder: Pick<ToolFolder, "toolId" | "folderId">,
    change: Partial<Pick<ToolFolder, "filesSpaceId" | "namedAfter" | "move">>,
  ): Promise<void>;
  /** Has these tools' folders wait for their move. */
  abstract startMove(toolIds: readonly string[]): Promise<void>;
  /** Leaves the folders that still wait for their move where they are. */
  abstract leaveWaiting(why: string): Promise<void>;
  /** Forgets the last move once none of its folders waits, moves or was left. */
  abstract clearMoveIfDone(): Promise<void>;
  /** Forgets the folders and the leftovers in one Files space. */
  abstract forgetFilesSpace(filesSpaceId: string): Promise<void>;

  /** Those of longest ago first. */
  abstract leftovers(): Promise<readonly FolderLeftover[]>;
  /** Keeps it, or its new error. */
  abstract keepLeftover(leftover: FolderLeftover): Promise<void>;
  abstract deleteLeftover(id: string): Promise<void>;
}
