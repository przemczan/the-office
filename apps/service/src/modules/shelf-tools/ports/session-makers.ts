import type { UserMention } from "../domain/shelf-tool.js";

/** The person whose session a call came from, as a tool's records name them. */
export interface SessionMaker {
  readonly roleKey: string;
  readonly askedBy: UserMention | undefined;
  readonly threadId: string | undefined;
  /** Whether their permission profile has Web, as their Role card is now. */
  readonly mayUseWeb: boolean;
  /** Whether they run any command, by their permission profile and in this Thread too. */
  readonly mayRunAnything: boolean;
  /** Whether their Authority has `capture_idea`, and Task records on own work, at Allowed. */
  readonly mayCaptureIdeas: boolean;
  readonly mayCreateTasks: boolean;
  /** Whether it has Task records and Ideas, and Moving work, at Allowed on others' work. */
  readonly mayChangeWork: boolean;
  readonly mayMoveWork: boolean;
  /** Whether their Authority has Read files at Allowed, and Write files wherever they write. */
  readonly mayReadFiles: boolean;
  readonly mayWriteFiles: boolean;
  /** Whether their Authority has Look at apps at Allowed. */
  readonly mayLookAtApps: boolean;
}

/** Who works in an engine session. */
export abstract class SessionMakers {
  /** Undefined when nobody keeps the session. */
  abstract makerIn(sessionId: string): Promise<SessionMaker | undefined>;
}
