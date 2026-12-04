import type {
  AttachmentRemoval,
  AutoModeChange,
  EditedRecord,
  RecordEdit,
} from "../domain/record-edits.js";

/**
 * The kept edits of Tasks, Ideas and Initiatives, which their repositories save with each change that
 * makes them (`edits` on the change), read here for a record's History.
 */
export abstract class RecordEdits {
  /** The record's kept edits, in the order they were saved; none for a record nobody edited. */
  abstract of(record: EditedRecord): Promise<readonly RecordEdit[]>;

  /**
   * The record's Attachment removals, in the order they were saved; kept with the removal itself
   * (`AttachmentRepository.removeAll`), not with a change of the record.
   */
  abstract attachmentRemovalsOf(record: EditedRecord): Promise<readonly AttachmentRemoval[]>;

  /**
   * The record's Auto mode changes, in the order they were saved; kept with the change that made
   * them (`autoModeChanges` on the change).
   */
  abstract autoModeChangesOf(record: EditedRecord): Promise<readonly AutoModeChange[]>;
}
