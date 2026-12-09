/**
 * Who is at work in an engine session, and on what, for the Office actions Files carries out in
 * their name (spec §5.3, "Domain events": a change records who made it and the work it was made
 * for). Conversations keeps every Thread's session; the composition root binds it.
 */
export abstract class SessionPeople {
  /** The key of the Role the session's person fills; undefined for a session nobody keeps. */
  abstract personInSession(sessionId: string): Promise<string | undefined>;

  /** The user who wrote the newest user message of the session's Thread; undefined if none. */
  abstract askedByInSession(
    sessionId: string,
  ): Promise<{ readonly userId: string; readonly name: string } | undefined>;

  /** The id of the Thread that has the session now; undefined when none has it. */
  abstract threadInSession(sessionId: string): Promise<string | undefined>;

  /** The Task whose Thread has the session now; undefined for any other session. */
  abstract taskInSession(sessionId: string): Promise<string | undefined>;

  /** The Initiative whose Thread has the session now; undefined for any other session. */
  abstract initiativeInSession(sessionId: string): Promise<string | undefined>;
}
