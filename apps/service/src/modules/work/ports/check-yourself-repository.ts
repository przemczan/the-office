import type { UserRef } from "../domain/author.js";
import type { CheckYourselfPlace, CheckYourselfStatement } from "../domain/check-yourself.js";

/**
 * Where the Done Tasks' Check yourself lists are kept (spec §2.1.3). TaskRepository writes a list
 * with its Task's move to Done, and a Bug Task opened from a statement with that Task's creation.
 */
export abstract class CheckYourselfRepository {
  /** The Task's list in the Definition of Done's order; empty for a Task with none. */
  abstract of(taskId: string): Promise<readonly CheckYourselfStatement[]>;

  /** Ticks an unticked statement. Whether it did: the first tick is kept. */
  abstract tick(place: CheckYourselfPlace, by: UserRef, at: Date): Promise<boolean>;

  /** Clears a statement's tick, with who ticked it and when. Whether there was one. */
  abstract untick(place: CheckYourselfPlace): Promise<boolean>;
}
