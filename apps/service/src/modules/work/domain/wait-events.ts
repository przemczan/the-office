import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { WaitRecordRef } from "./waits-for.js";

/** An Idea or an Initiative now waits for another (spec 2.1.4, "Waits for"). */
export class WaitAdded extends DomainEvent {
  constructor(
    readonly waiting: WaitRecordRef,
    readonly waitsFor: WaitRecordRef,
    at: Date,
  ) {
    super(at);
  }
}

/** An Idea or an Initiative no longer waits for another. */
export class WaitRemoved extends DomainEvent {
  constructor(
    readonly waiting: WaitRecordRef,
    readonly waitsFor: WaitRecordRef,
    at: Date,
  ) {
    super(at);
  }
}

/** Shaping an Idea moved its waits to the Initiative, or removed them as it became a Task. */
export class WaitsChangedOnShaping extends DomainEvent {
  constructor(
    readonly ideaId: string,
    /** Every record whose waits changed, the Idea and the Initiative among them. */
    readonly recordIds: readonly string[],
    at: Date,
  ) {
    super(at);
  }
}
