import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { BackgroundStopReason } from "./shelf-tool.js";
import type { ToolEvent } from "./tool-event.js";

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

/** Something the tool declared happened, for its open pages. */
export class ShelfToolTold extends DomainEvent {
  constructor(
    readonly toolId: string,
    readonly event: ToolEvent,
  ) {
    super();
  }
}

/** The user answered a create the tool asked first in the background. */
export class ShelfToolRequestAnswered extends DomainEvent {
  constructor(
    readonly toolId: string,
    readonly requestId: string,
    /** The Idea or Task it made; null for none. */
    readonly created: string | null,
    /** The tools behind the events of the run that asked. */
    readonly causes: readonly string[],
  ) {
    super();
  }
}

/** The Office stopped a tool's background part until a user starts it again. */
export class ShelfToolBackgroundStopped extends DomainEvent {
  constructor(
    readonly toolId: string,
    /** Its name as it was then. */
    readonly name: string,
    readonly why: BackgroundStopReason,
  ) {
    super();
  }
}

/** The tools' folder, a tool's own folder, how much it holds or the move of them all changed. */
export class ShelfToolFoldersChanged extends DomainEvent {}
