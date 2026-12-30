import { DomainEvent } from "../../../platform/events/domain-event.js";
import type { EngineId } from "../../engine/index.js";
import type { Decision } from "./decision.js";
import type { LiveView } from "./live-view.js";
import type { Message, MessageDelivery } from "./message.js";
import type { Proposal } from "./proposal.js";
import type {
  OutputChunk,
  SessionWhere,
  SubAgentMessage,
  SubAgentOrProcess,
} from "./sub-agents-and-processes.js";
import type { StartedByTool, Thread, ToolQuestionOutcome } from "./thread.js";

export class ThreadStarted extends DomainEvent {
  constructor(readonly thread: Thread) {
    super(thread.startedAt);
  }
}

export class ThreadRenamed extends DomainEvent {
  constructor(
    readonly thread: Thread,
    renamedAt: Date,
  ) {
    super(renamedAt);
  }
}

/** The user has seen more of a chat Thread, which may leave nobody answered there. */
export class ThreadSeen extends DomainEvent {
  constructor(
    readonly thread: Thread,
    seenAt: Date,
  ) {
    super(seenAt);
  }
}

/** A chat Thread or an Experiment's was deleted, with everything kept in it but the records made there. */
export class ThreadDeleted extends DomainEvent {
  constructor(
    /** The Thread as it was, its home and person included. */
    readonly thread: Thread,
    deletedAt: Date,
  ) {
    super(deletedAt);
  }
}

/**
 * Messages joined the Thread's log; the first of the user's also titles an untitled Thread.
 * `threadChanged` when the Thread changed besides its log, as its title, state or session did.
 */
export class MessagesLogged extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly messages: readonly Message[],
    loggedAt: Date,
    readonly threadChanged: boolean,
  ) {
    super(loggedAt);
  }
}

/**
 * Messages the user wrote into a running Stage Thread reached the person, never will, or wait again
 * as a Stage's next run carries them.
 */
export class DeliveryMarked extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly messageIds: readonly string[],
    readonly delivery: MessageDelivery,
    markedAt: Date,
  ) {
    super(markedAt);
  }
}

/** A turn of the person's ended: the Thread's tokens, its session's context and its state changed. */
export class TurnEnded extends DomainEvent {
  constructor(
    readonly thread: Thread,
    endedAt: Date,
  ) {
    super(endedAt);
  }
}

/**
 * The turn a Shelf tool's question started ended, and with it the question (spec §2.19.1, "Asking a
 * person"): `thread.startedByTool.ended` says how. Published once a question.
 */
export class ToolQuestionEnded extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly startedByTool: StartedByTool,
    readonly outcome: ToolQuestionOutcome,
    /** The person's message; undefined unless they answered. */
    readonly answer: string | undefined,
    endedAt: Date,
  ) {
    super(endedAt);
  }
}

/** The person's running turn counted more tokens on the Thread, before the turn's own count. */
export class TokensCounted extends DomainEvent {
  constructor(
    readonly thread: Thread,
    countedAt: Date,
  ) {
    super(countedAt);
  }
}

/** The person's running turn read the session's context again, before the turn's own reading. */
export class ContextRead extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readAt: Date,
  ) {
    super(readAt);
  }
}

/**
 * A Stage's session moved from the engine `from` to the Stand-in Engine `to`, as `from` refused a
 * turn for a used-up usage window (spec 5.4): it goes on there, and the Thread logged a line saying
 * so (`messages`).
 */
export class ThreadSessionMovedToEngine extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly from: EngineId,
    readonly to: EngineId,
    readonly messages: readonly Message[],
    movedAt: Date,
  ) {
    super(movedAt);
  }
}

/** The user chose "Start fresh" or "Continue anyway" for the next message, or went back to the policy. */
export class ContextOverrideChosen extends DomainEvent {
  constructor(
    readonly thread: Thread,
    chosenAt: Date,
  ) {
    super(chosenAt);
  }
}

/** An Agent opened a Decision in the Thread it works in: it waits on the user. */
export class DecisionOpened extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly decision: Decision,
  ) {
    super(decision.askedAt);
  }
}

/** The user answered a Decision, and the asking person takes the answer as their next message. */
export class DecisionAnswered extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly decision: Decision,
    answeredAt: Date,
  ) {
    super(answeredAt);
  }
}

/** A Decision nobody had answered was closed, as its Task was dropped: nobody waits on it now. */
export class DecisionClosed extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly decision: Decision,
    closedAt: Date,
  ) {
    super(closedAt);
  }
}

/**
 * A Decision waits anew: on the user again, as when the session its answer went to never started
 * or its Consultant can't answer it, or on the Consultant it was passed on to.
 */
export class DecisionReopened extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly decision: Decision,
    reopenedAt: Date,
  ) {
    super(reopenedAt);
  }
}

/** A person drafted a Proposal in the Thread, shown there as a card; it waits on the user. */
export class ProposalDrafted extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly proposal: Proposal,
  ) {
    super(proposal.draftedAt);
  }
}

/** The user applied a Proposal: the module that owns what it changes carried it out. */
export class ProposalApplied extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly proposal: Proposal,
    appliedAt: Date,
  ) {
    super(appliedAt);
  }
}

/** The user declined a Proposal: nothing changed. */
export class ProposalDeclined extends DomainEvent {
  constructor(
    readonly thread: Thread,
    readonly proposal: Proposal,
    declinedAt: Date,
  ) {
    super(declinedAt);
  }
}

/** Settings saved a new size threshold; the next continuation of every Thread reads it. */
export class SizeThresholdChanged extends DomainEvent {
  constructor(readonly sizeThreshold: number) {
    super();
  }
}

/** A new version of the Office instructions was saved; sessions started from now on get it. */
export class OfficeInstructionsChanged extends DomainEvent {
  constructor(readonly version: number) {
    super();
  }
}

/** Settings switched drawn parts in chats on or off; each chat's next message reads it. */
export class DrawnPartsSettingChanged extends DomainEvent {
  constructor(readonly drawnParts: boolean) {
    super();
  }
}

/** A Sub-agent or a Process started, changed or ended: the whole item as the list reads it. */
export class SubAgentOrProcessChanged extends DomainEvent {
  constructor(
    readonly where: SessionWhere,
    readonly item: SubAgentOrProcess,
    readonly change: "started" | "changed" | "ended",
    changedAt: Date,
  ) {
    super(changedAt);
  }
}

/** A Sub-agent's new messages and tool calls were kept, each with its sequence. */
export class SubAgentMessagesKept extends DomainEvent {
  constructor(
    readonly where: SessionWhere,
    readonly callId: string,
    readonly messages: readonly SubAgentMessage[],
    keptAt: Date,
  ) {
    super(keptAt);
  }
}

/** A chunk of a Process's output was kept: whole lines, masked. */
export class ProcessOutputKept extends DomainEvent {
  constructor(
    readonly where: SessionWhere,
    readonly callId: string,
    readonly chunk: OutputChunk,
    keptAt: Date,
  ) {
    super(keptAt);
  }
}

/** What a person of The Office is doing now changed: the whole Live view, as read after it. */
export class LiveViewChanged extends DomainEvent {
  constructor(readonly liveView: LiveView) {
    super();
  }
}
