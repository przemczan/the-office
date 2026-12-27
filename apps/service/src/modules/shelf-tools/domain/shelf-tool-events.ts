import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { BackgroundStopReason } from "./shelf-tool.js";
import type { ToolEvent } from "./tool-event.js";
import type { NotificationOpens } from "./tool-notification.js";
import type { QuestionEnding } from "./tool-question.js";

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

/** A tool sent a Notification to every user. */
export class ShelfToolNotified extends DomainEvent {
  constructor(
    /** The tool with its name and mark as they were then. */
    readonly tool: {
      readonly id: string;
      readonly name: string;
      readonly icon: string;
      readonly colour: string;
    },
    readonly notificationId: string,
    /** The tool's own words, one line. */
    readonly text: string,
    readonly opens: NotificationOpens,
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

/** What a tool's request was for, and what the user's answer came to: null for nothing. */
export type RequestOutcome =
  | { readonly request: "create"; readonly created: string | null }
  /** The Idea or Task it changed, dropped or started; a drop is a change. */
  | { readonly request: "change" | "start"; readonly about: string | null };

/** The user answered a create, a change or a Start the tool asked first in the background. */
export class ShelfToolRequestAnswered extends DomainEvent {
  constructor(
    readonly toolId: string,
    readonly requestId: string,
    readonly outcome: RequestOutcome,
    /** The tools behind the events of the run that asked. */
    readonly causes: readonly string[],
    answeredAt: Date,
  ) {
    super(answeredAt);
  }
}

/** A question the tool put to a person ended, or the user declined it. */
export class ShelfToolQuestionAnswered extends DomainEvent {
  constructor(
    readonly toolId: string,
    readonly questionId: string,
    /** Whether an open page asked it, rather than a background run. */
    readonly byPage: boolean,
    readonly ending: QuestionEnding,
    /** The tools behind what made the tool ask. */
    readonly causes: readonly string[],
    endedAt: Date,
  ) {
    super(endedAt);
  }
}

/** A tool used the tokens of its office day; told once a day, whatever is refused after. */
export class ShelfToolTokenLimitReached extends DomainEvent {
  constructor(
    readonly toolId: string,
    /** Its name as it was then. */
    readonly name: string,
    readonly tokenLimit: number,
  ) {
    super();
  }
}

/** A user gave a tool a higher daily token limit than it had. */
export class ShelfToolTokenLimitRaised extends DomainEvent {
  constructor(readonly toolId: string) {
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
