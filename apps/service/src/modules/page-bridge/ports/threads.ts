/** A Thread a tab may be shared with. */
export interface ShareableThread {
  readonly id: string;
  readonly kind: "chat" | "task";
  /** What the user reads it as; falls back to its person's chat or Task. */
  readonly title: string;
  readonly path: string;
}

/** Conversations' Threads as the page bridge uses them; bound in the module. */
export abstract class Threads {
  /** The Thread when a tab may be shared with it; undefined when there is none or it can't be. */
  abstract shareable(threadId: string): Promise<ShareableThread | undefined>;

  /** The id of the Thread that has the engine session `sessionId` now; undefined when none has. */
  abstract inSession(sessionId: string): Promise<string | undefined>;

  /**
   * The user the Thread belongs to: whoever wrote its newest user message. Undefined when no user
   * wrote one.
   */
  abstract belongsTo(threadId: string): Promise<string | undefined>;

  /** The key of the Role the session's person fills; undefined for a session nobody keeps. */
  abstract personInSession(sessionId: string): Promise<string | undefined>;

  /** What a session's long work hears the session stop by. */
  abstract stopSignalOf(sessionId: string): AbortSignal;

  /** Logs The Office's line in the Thread's log. */
  abstract logLine(threadId: string, text: string): Promise<void>;
}

/** The person's Authority for Read the page, read on every call. */
export abstract class ReadThePageAuthority {
  /** Whether the Role's Authority allows Read the page now. */
  abstract allows(roleKey: string): Promise<boolean>;
}

/** The person's Authority for Operate the page, read on every call. */
export abstract class OperateThePageAuthority {
  /** Whether the Role's Authority allows Operate the page now. */
  abstract allows(roleKey: string): Promise<boolean>;
}
