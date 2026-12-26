import { DomainEvent } from "../../../platform/events/domain-event.js";

/** A Project's Routine was added, changed, confirmed, switched or removed, or a run of it moved. */
export class RoutineChanged extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly routineId: string,
  ) {
    super();
  }
}

/**
 * A Routine's run couldn't start, for reasons the user wasn't told since a run last started (spec
 * 2.20, "When it can't run").
 */
export class RoutineCouldNotStart extends DomainEvent {
  constructor(
    readonly projectId: string,
    readonly routineId: string,
    readonly title: string,
    readonly reasons: readonly string[],
  ) {
    super();
  }
}
