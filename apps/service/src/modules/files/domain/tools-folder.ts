import type { FilesSpaceAuthor } from "./files-space-records.js";

/**
 * The tools' folder as Files keeps it (spec §2.17, "The tools' folder"): one folder of a Files
 * space, by its entry's id, so it follows the folder through moves and renames.
 */
export interface ToolsFolderSetting {
  readonly filesSpaceId: string;
  readonly folderEntryId: string;
  readonly setBy: FilesSpaceAuthor;
  readonly setAt: Date;
}
