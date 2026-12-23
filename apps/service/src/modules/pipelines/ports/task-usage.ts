import type { ConsultationTokens } from "../domain/stage-budget.js";

/**
 * What each Task's Consultations have used, which Conversations counts; the composition root binds
 * it. A Stage's budget counts the ones the Stage asked for beside its own runs' tokens.
 */
export abstract class TaskUsage {
  /** Every Consultation on the Task, whoever asked for it. */
  abstract consultationsOn(taskId: string): Promise<readonly ConsultationTokens[]>;
}
