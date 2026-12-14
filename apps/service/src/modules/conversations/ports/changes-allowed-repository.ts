import type { UserRef } from "../domain/user.js";

/** What pressing Allow changes did: allowed them at once, or queued them for the answer's end. */
export type ChangesAllowedOutcome = "allowed" | "queued";

/** What Switch off did: switched allowed changes off, cancelled a queued switch-on, or nothing. */
export type ChangesSwitchedOff = "switched-off" | "cancelled" | "none";

/**
 * Where Allow changes is kept, by Thread: each Caretaker Thread the user allowed changes in, and
 * each switch-on queued while the Caretaker answers (spec §2.4.1). Each write holds the Thread's
 * record, as a change to the Thread does, so whether it is answering can't change in between.
 */
export abstract class ChangesAllowedRepository {
  /**
   * Allows changes in the Thread, or queues the switch-on while it is answering, checked and
   * written at once, so no answer begins or ends in between: "allowed" once they are (also when
   * they were already), "queued" while the Thread answers (a switch-on queued already keeps who
   * asked first).
   */
  abstract allowOrQueue(threadId: string, by: UserRef, at: Date): Promise<ChangesAllowedOutcome>;

  /**
   * Applies the Thread's queued switch-on once it isn't answering, checked and written at once:
   * who asked for it; undefined while it answers, or when none is queued.
   */
  abstract applyQueued(threadId: string, at: Date): Promise<UserRef | undefined>;

  /** Switches changes off in the Thread, or cancels its queued switch-on. */
  abstract switchOff(threadId: string): Promise<ChangesSwitchedOff>;

  /** Whether changes are allowed in the Thread. */
  abstract isAllowed(threadId: string): Promise<boolean>;

  /** Those of the Threads changes are allowed in, by their ids. */
  abstract allowedAmong(threadIds: readonly string[]): Promise<ReadonlySet<string>>;

  /** Those of the Threads with a switch-on queued, by their ids, each with who asked. */
  abstract queuedAmong(threadIds: readonly string[]): Promise<ReadonlyMap<string, UserRef>>;
}
