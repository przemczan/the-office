export interface ToolVersionMade {
  readonly toolId: string;
  readonly toolName: string;
  readonly version: number;
}

/** The Threads tools are made and changed in. */
export abstract class ToolThreads {
  /** Whose chat the Thread is in, by Role key; undefined when it is gone or in no chat. */
  abstract chatOf(threadId: string): Promise<string | undefined>;

  /** Shows a new version as a card in the session's Thread. */
  abstract postVersion(sessionId: string, made: ToolVersionMade): Promise<void>;
}
