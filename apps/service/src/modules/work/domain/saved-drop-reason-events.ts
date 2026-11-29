import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { SavedDropReason } from "./saved-drop-reason.js";

export class SavedDropReasonAdded extends DomainEvent {
  constructor(readonly savedDropReason: SavedDropReason) {
    super(savedDropReason.addedAt);
  }
}

export class SavedDropReasonRenamed extends DomainEvent {
  constructor(readonly savedDropReason: SavedDropReason) {
    super();
  }
}

export class SavedDropReasonRemoved extends DomainEvent {
  constructor(readonly savedDropReasonId: string) {
    super();
  }
}

/** A Drop used the saved reason's words, so it is now the last used. */
export class SavedDropReasonUsed extends DomainEvent {
  constructor(readonly savedDropReason: SavedDropReason) {
    super();
  }
}
