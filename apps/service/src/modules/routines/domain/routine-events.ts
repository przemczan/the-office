import { DomainEvent } from "../../../platform/events/domain-event.js";

/** A Project's Routine was added, changed, confirmed, switched or removed. */
export class RoutineChanged extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly routineId: string,
  ) {
    super();
  }
}
