import { DomainEvent } from "../../../platform/events/domain-event.js";

/** A tool was made, changed, switched on or off, removed, restored or deleted for good. */
export class ShelfToolChanged extends DomainEvent {
  constructor(readonly toolId: string) {
    super();
  }
}
