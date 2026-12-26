import type { ToolFileChange, ToolFilesEntry } from "../domain/tool-folder.js";
import type { RecordPlace } from "../domain/tool-create.js";

/** What open tools changed in their folders, in the tools' records (spec §2.19, "The record"). */
export abstract class ToolFileChangesRepository {
  /**
   * Counts the change on the user's last entry of that version after `joinedSince`, or adds one.
   * Whether it is a new one.
   */
  abstract count(change: ToolFileChange, joinedSince: Date): Promise<boolean>;
  /** The tool's entries, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolFilesEntry[]>;
  abstract deleteBefore(time: Date): Promise<void>;
}
