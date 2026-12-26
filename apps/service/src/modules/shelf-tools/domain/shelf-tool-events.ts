import { DomainEvent } from "../../../platform/events/domain-event.js";

/** A tool was made, changed, switched on or off, removed, restored or deleted for good. */
export class ShelfToolChanged extends DomainEvent {
  constructor(readonly toolId: string) {
    super();
  }
}

/** A tool's saved data changed. */
export class ShelfToolDataChanged extends DomainEvent {
  constructor(
    readonly toolId: string,
    /** The opening of the tool that changed it; null for a change made beside its page. */
    readonly page: string | null,
    /** The names of the values changed; null when any may have. */
    readonly names: readonly string[] | null,
  ) {
    super();
  }
}

/** A tool's record has a new entry, or one of its entries changed. */
export class ShelfToolRecordChanged extends DomainEvent {
  constructor(readonly toolId: string) {
    super();
  }
}

/** A tool reached its limit of Ideas and Tasks an hour; told once, not for each create refused after. */
export class ShelfToolCreateLimitReached extends DomainEvent {
  constructor(
    readonly toolId: string,
    /** Its name as it was then. */
    readonly name: string,
  ) {
    super();
  }
}
