import type { VersionWork } from "../domain/access-by-person.js";
import type { AccessGiven } from "../domain/access-given.js";
import type { BackgroundPart } from "../domain/declaration.js";
import type { DataChange, SavedData } from "../domain/saved-data.js";
import type { DoneBy, ShelfTool, ToolVersion } from "../domain/shelf-tool.js";
import type { ListedFile, ToolFile } from "../domain/tool-files.js";
import type { SecretsChange, SetSecret } from "../domain/tool-secret.js";
import type { WaitReason } from "../domain/version-review.js";

/** A version with how much it holds. */
export interface KeptVersion extends ToolVersion, VersionWork {
  readonly files: number;
  readonly bytes: number;
}

/** A tool on the shelf with its version that waits for the user. */
export interface ToolWithWaiting {
  readonly tool: ShelfTool;
  readonly version: VersionWork &
    Pick<ToolVersion, "number" | "madeAt" | "declaration" | "waitsFor">;
  /** The versions kept, by number. */
  readonly versions: ReadonlyMap<number, VersionWork>;
}

/** A tool that is on, with what its version in use runs in the background and is told of. */
export interface ListeningTool {
  readonly tool: ShelfTool;
  readonly background: BackgroundPart;
}

/** What putting a version in use goes by. */
export interface VersionToUse extends Pick<
  ToolVersion,
  "author" | "declaration" | "madeFrom" | "waitsFor"
> {
  /** Who allowed it on its review; null when nobody did, or did before The Office kept it. */
  readonly allowed: DoneBy | null;
}

/** A tool as a change finds it. */
export interface ToolToChange {
  readonly tool: ShelfTool;
  /** The versions kept, by number. */
  readonly versions: ReadonlyMap<number, VersionToUse>;
  readonly data: SavedData;
  /** The secrets a user typed, without their values. */
  readonly secrets: readonly SetSecret[];
}

/** What a change makes of the tool, and does to its saved data. */
export interface ToolChange {
  readonly tool: ShelfTool;
  readonly data?: DataChange | undefined;
  readonly secrets?: SecretsChange | undefined;
  /** The new reasons a kept version has to wait. */
  readonly waits?: { readonly version: number; readonly for: readonly WaitReason[] };
  /** The access someone gave with it, kept in the record, and on the version when they allowed one. */
  readonly given?: AccessGiven | undefined;
}

export interface NewVersion extends ToolChange {
  readonly version: ToolVersion;
  readonly files: readonly ToolFile[];
}

/** The tools with their versions and files, removed ones included until deleted for good. */
export abstract class ShelfToolRepository {
  /** The tools on the shelf, by name. */
  abstract onShelf(): Promise<readonly ShelfTool[]>;

  /** The removed tools, the one removed last first. */
  abstract removed(): Promise<readonly ShelfTool[]>;

  /** The tools on the shelf one of whose versions waits for the user. */
  abstract waiting(): Promise<readonly ToolWithWaiting[]>;

  /** The tools switched on whose version in use declares events. */
  abstract listening(): Promise<readonly ListeningTool[]>;

  abstract find(toolId: string): Promise<ShelfTool | undefined>;

  /** The kept versions, newest first. */
  abstract versions(toolId: string): Promise<readonly KeptVersion[]>;

  /** The files of a kept version by path; empty when the version isn't kept. */
  abstract files(toolId: string, version: number): Promise<readonly ToolFile[]>;

  /** The same files, without reading what is in them. */
  abstract listedFiles(toolId: string, version: number): Promise<readonly ListedFile[]>;

  abstract file(toolId: string, version: number, path: string): Promise<ToolFile | undefined>;

  abstract add(made: NewVersion): Promise<void>;

  /**
   * Saves what `change` makes of the tool, held from everyone else meanwhile; undefined when there
   * is no such tool. What `change` throws leaves the tool and its data as they were.
   */
  abstract update(
    toolId: string,
    change: (now: ToolToChange) => ToolChange,
  ): Promise<ToolChange | undefined>;

  /**
   * As `update`, saving a new version made from the files of `versionToChange`, and dropping the
   * versions no longer kept.
   */
  abstract addVersion(
    toolId: string,
    make: (now: ToolToChange, filesBefore: readonly ToolFile[]) => NewVersion,
  ): Promise<ToolChange | undefined>;

  /** Deletes a removed tool with its versions; false when it isn't under Removed tools. */
  abstract deleteRemoved(toolId: string): Promise<boolean>;

  /** Deletes every tool removed before `time`; answers their ids. */
  abstract deleteRemovedBefore(time: Date): Promise<readonly string[]>;

  /** Deletes the file contents no version holds any more. */
  abstract deleteUnusedContents(): Promise<void>;
}
