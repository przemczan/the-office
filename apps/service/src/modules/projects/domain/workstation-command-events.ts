import { DomainEvent } from "../../../platform/events/domain-event.js";

/** A Workstation command ran and ended; it carries no output. */
export class WorkstationCommandFinished extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly runId: string,
    finishedAt: Date,
  ) {
    super(finishedAt);
  }
}
