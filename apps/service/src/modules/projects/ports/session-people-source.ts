import type { ActingUser } from "../domain/acted-by.js";

/** A person as a record of what they did keeps them. */
export interface PersonCard {
  readonly name: string;
  readonly title: string;
}

/**
 * Who is at work in an engine session, for the Office actions of Projects a person calls. The
 * module keeping every Thread's session gives it as it starts.
 */
export interface SessionPeopleSource {
  /** The key of the Role the session's person fills; undefined for a session nobody keeps. */
  personInSession(sessionId: string): Promise<string | undefined>;

  /** That person's name and title as they are now; undefined for a session nobody keeps. */
  cardInSession(sessionId: string): Promise<PersonCard | undefined>;

  /** The Task whose Thread the session is; undefined for a chat's or an Initiative's. */
  taskInSession(sessionId: string): Promise<string | undefined>;

  /** The Thread that has the session now, a Stage Thread's too; undefined when none has it. */
  threadInSession(sessionId: string): Promise<string | undefined>;

  /** The user who wrote the newest user message of the session's Thread; undefined if none. */
  askedByInSession(sessionId: string): Promise<ActingUser | undefined>;
}
