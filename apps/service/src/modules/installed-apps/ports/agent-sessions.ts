import type { RecordAuthor } from "../domain/record.js";

/** A person as the record names them: whose Agent acts, in which Thread, and who asked. */
export type PersonAuthor = Extract<RecordAuthor, { readonly kind: "person" }>;

/** Whose Agent calls from an engine session. */
export abstract class AgentSessions {
  /** Undefined for a session no Thread has now. */
  abstract authorIn(sessionId: string): Promise<PersonAuthor | undefined>;

  /** Aborted once the session ends, as Stop and the fire alarm end it. */
  abstract stopOf(sessionId: string): AbortSignal;

  /** The name of whoever fills the Role, or the Role's title when nobody does. */
  abstract nameOf(roleKey: string): Promise<string>;
}
