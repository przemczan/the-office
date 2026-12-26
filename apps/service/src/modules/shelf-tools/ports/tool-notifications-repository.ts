import type { RecordPlace } from "../domain/tool-create.js";
import type { ToolNotificationEntry } from "../domain/tool-notification.js";

/** What tools told the users, in the tools' records (spec §2.19, "The record"). */
export abstract class ToolNotificationsRepository {
  /** Adds it unless the tool sent `most` since `since` already; whether it did. */
  abstract addWithin(
    limit: { readonly most: number; readonly since: Date },
    notification: ToolNotificationEntry,
  ): Promise<boolean>;
  /** The tool's entries, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolNotificationEntry[]>;
  abstract deleteBefore(time: Date): Promise<void>;
}
