import type {
  AutoModeAction,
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

  /** Keeps what Auto mode did on the Task, for its History. */
  abstract keepAutoModeAction(taskId: string, action: AutoModeAction): Promise<void>;

  /** The Task's Auto mode actions, in the order they were kept. */
  abstract autoModeActionsOf(taskId: string): Promise<readonly AutoModeAction[]>;
}
