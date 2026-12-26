import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { Now, ToolRequestWaiting } from "./now.js";

/** Now or the status strip changed: what needs the user, what runs, or the Office's figures. */
export class NowChanged extends DomainEvent {
  constructor(readonly now: Now) {
    super();
  }
}

/** What Shelf tools told the users changed: one came, or some were handled. */
export class ToolMessagesChanged extends DomainEvent {}

/** What Shelf tools ask to create from the background changed: one came, or one ended. */
export class ToolRequestsChanged extends DomainEvent {
  constructor(
    /** All that wait for the user now. */
    readonly waiting: readonly ToolRequestWaiting[],
    /** The requests that waited before and don't any more, by id. */
    readonly ended: readonly string[],
  ) {
    super();
  }
}

/** An Experiment's outcome was kept, so Since you left has a new line. */
export class ExperimentOutcomeKept extends DomainEvent {}
