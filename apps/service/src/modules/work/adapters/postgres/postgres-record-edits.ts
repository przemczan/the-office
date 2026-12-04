import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type {
  AutoModeAction,
  AttachmentRemoval,
  AutoModeChange,
  EditedRecord,
  RecordEdit,
} from "../../domain/record-edits.js";
import { RecordEdits } from "../../ports/record-edits.js";
import { attachmentRemovalsOf, autoModeChangesOf, canBeRowId, editsOf } from "./work-rows.js";
import { autoModeActions } from "./work.schema.js";

/** The kept edits in `record_edits`, which the Work repositories write with each change. */
@Injectable()
export class PostgresRecordEdits extends RecordEdits {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  of(record: EditedRecord): Promise<readonly RecordEdit[]> {
    return editsOf(this.database, record);
  }

  attachmentRemovalsOf(record: EditedRecord): Promise<readonly AttachmentRemoval[]> {
    return attachmentRemovalsOf(this.database, record);
  }

  autoModeChangesOf(record: EditedRecord): Promise<readonly AutoModeChange[]> {
    return autoModeChangesOf(this.database, record);
  }

  async keepAutoModeAction(taskId: string, action: AutoModeAction): Promise<void> {
    await this.database.insert(autoModeActions).values({
      taskId,
      action: action.action,
      at: action.at,
      details: action.details,
    });
  }

  async autoModeActionsOf(taskId: string): Promise<readonly AutoModeAction[]> {
    if (!canBeRowId(taskId)) return [];
    const rows = await this.database
      .select()
      .from(autoModeActions)
      .where(eq(autoModeActions.taskId, taskId))
      .orderBy(autoModeActions.id);
    return rows.map(({ action, at, details }) => ({ action, at, details }));
  }
}
