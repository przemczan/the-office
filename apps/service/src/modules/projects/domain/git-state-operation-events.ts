import { DomainEvent } from "../../../platform/events/domain-event.js";

/** A git-state operation's record started, ended, or was found interrupted. */
export class GitStateOperationRecorded extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly operationId: string,
    /** The Task, for a Task's operation; null for a Project's. */
    readonly taskId: string | null,
    occurredAt?: Date,
  ) {
    super(occurredAt);
  }
}
