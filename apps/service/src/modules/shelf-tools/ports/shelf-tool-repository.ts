import type { ShelfTool, ToolVersion } from "../domain/shelf-tool.js";
import type { ToolFile } from "../domain/tool-files.js";

/** A version with how much it holds. */
export interface KeptVersion extends ToolVersion {
  readonly files: number;
  readonly bytes: number;
}

export interface NewVersion {
  readonly tool: ShelfTool;
  readonly version: ToolVersion;
  readonly files: readonly ToolFile[];
}

/** The tools with their versions and files, removed ones included until deleted for good. */
export abstract class ShelfToolRepository {
  /** The tools on the shelf, by name. */
  abstract onShelf(): Promise<readonly ShelfTool[]>;

  /** The removed tools, the one removed last first. */
  abstract removed(): Promise<readonly ShelfTool[]>;

  abstract find(toolId: string): Promise<ShelfTool | undefined>;

  /** The kept versions, newest first. */
  abstract versions(toolId: string): Promise<readonly KeptVersion[]>;

  /** The files of a kept version by path; empty when the version isn't kept. */
  abstract files(toolId: string, version: number): Promise<readonly ToolFile[]>;

  abstract file(toolId: string, version: number, path: string): Promise<ToolFile | undefined>;

  abstract add(made: NewVersion): Promise<void>;

  /**
   * Saves what `change` makes of the tool, held from everyone else meanwhile; undefined when there
   * is no such tool. What `change` throws leaves the tool as it was. `keptVersions` are the numbers
   * of the versions kept as the change is made.
   */
  abstract update(
    toolId: string,
    change: (tool: ShelfTool, keptVersions: readonly number[]) => ShelfTool,
  ): Promise<ShelfTool | undefined>;

  /**
   * As `update`, saving a new version made from the files of the one in use, and dropping the
   * versions no longer kept.
   */
  abstract addVersion(
    toolId: string,
    make: (tool: ShelfTool, filesInUse: readonly ToolFile[]) => NewVersion,
  ): Promise<ShelfTool | undefined>;

  /** Deletes a removed tool with its versions; false when it isn't under Removed tools. */
  abstract deleteRemoved(toolId: string): Promise<boolean>;

  /** Deletes every tool removed before `time`; answers their ids. */
  abstract deleteRemovedBefore(time: Date): Promise<readonly string[]>;

  /** Deletes the file contents no version holds any more. */
  abstract deleteUnusedContents(): Promise<void>;
}
