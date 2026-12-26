import type { UserMention } from "../domain/shelf-tool.js";

/** The person whose session a call came from, as a tool's records name them. */
export interface SessionMaker {
  readonly roleKey: string;
  readonly askedBy: UserMention | undefined;
  readonly threadId: string | undefined;
}

/** Who works in an engine session. */
export abstract class SessionMakers {
  /** Undefined when nobody keeps the session. */
  abstract makerIn(sessionId: string): Promise<SessionMaker | undefined>;
}
