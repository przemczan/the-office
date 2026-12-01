import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { SharedTabAccess, SharedTabEndedWhy } from "./shared-tab.js";

/** A user shared a tab with a Thread. */
export class SharedTabStarted extends DomainEvent {
  constructor(
    readonly sharedTabId: string,
    readonly userId: string,
    readonly userName: string,
    readonly threadId: string,
    /** The page the tab was on when it was shared; null when it didn't say. */
    readonly route: string | null,
    readonly access: SharedTabAccess,
  ) {
    super();
  }
}

/** A share ended: stopped, its tab closed or signed out. */
export class SharedTabEnded extends DomainEvent {
  constructor(
    readonly sharedTabId: string,
    readonly userId: string,
    readonly threadId: string,
    readonly why: SharedTabEndedWhy,
  ) {
    super();
  }
}
