import type { OpenTaskDecision } from "../domain/initiative-planning.js";
import type { AutoModeDecision } from "../domain/record-edits.js";
import type { DecisionWaitingOnTheUser } from "../domain/record-words.js";

/** The Decisions on Tasks' conversations, which Conversations keeps; the composition root binds it. */
export abstract class TaskDecisions {
  /** How many Decisions on the Task wait on the user. */
  abstract openOn(taskId: string): Promise<number>;
  /** As `openOn` for each of the Tasks, by its id, from one read; no entry for one with none. */
  abstract openOnEach(taskIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  /**
   * How many Decisions on the Task await the answer the user would give, in any of its Threads:
   * those waiting on the user and those put to a person in the user's place in Auto mode (spec
   * §2.1.5).
   */
  abstract awaitingTheUsersAnswerOn(taskId: string): Promise<number>;
  /**
   * The Decisions waiting on the user in the Thread, the first asked first: in an Initiative's
   * planning Thread, one per Task at most and one on no Task (`taskId` undefined) at most.
   */
  abstract openInThread(threadId: string): Promise<readonly OpenTaskDecision[]>;
  /** The ids of the Tasks a Decision waiting on the user is open on, each once. */
  abstract tasksWithOpenDecisions(): Promise<readonly string[]>;
  /** The Decisions on the Task waiting on the user, in any of its Threads, the first asked first. */
  abstract waitingOnTheUserOn(taskId: string): Promise<readonly DecisionWaitingOnTheUser[]>;
  /**
   * The Decisions on the Task routed in Auto mode, in any of its Threads, the first asked first:
   * to whom each was put, each pass-on with its category, and who answered, for its History.
   */
  abstract autoModeRecordsOn(taskId: string): Promise<readonly AutoModeDecision[]>;
  /**
   * As `autoModeRecordsOn`, for the Decisions on the Initiative as a whole (on no Task) its planning
   * Threads routed in Auto mode, for the Initiative's History.
   */
  abstract autoModeRecordsOnInitiative(initiativeId: string): Promise<readonly AutoModeDecision[]>;
  /**
   * Closes every Decision still open on the dropped Task, waiting on the user or put to a
   * Consultant, in any of its Threads; nothing when none is.
   */
  abstract closeOnDroppedTask(taskId: string): Promise<void>;
  /**
   * Closes every Decision on no Task still open in the ended Initiative's Threads, as "Closed: the
   * Initiative ended"; nothing when none is.
   */
  abstract closeOnInitiative(initiativeId: string): Promise<void>;
}
