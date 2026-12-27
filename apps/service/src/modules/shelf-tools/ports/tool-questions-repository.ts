import type { UserMention } from "../domain/shelf-tool.js";
import type { OldestAnswerable } from "../domain/tool-create.js";
import type {
  NewToolQuestion,
  QuestionContent,
  QuestionEnding,
  QuestionPlace,
  QuestionSource,
  RefusedQuestion,
  ToolQuestionEntry,
  UntoldQuestion,
  WaitingQuestion,
} from "../domain/tool-question.js";

/** How many questions that aren't refused a tool may have after `since`, and the office day whose tokens count. */
export interface QuestionLimit {
  readonly questions: number;
  readonly since: Date;
  readonly day: string;
}

/** The user's answer to a question asked first: `threadId` is the id its Thread will have, null for don't. */
export interface QuestionAnswer {
  readonly threadId: string | null;
  readonly by: UserMention;
  readonly at: Date;
}

/** A question as it was asked first, once answered. */
export interface AnsweredQuestion extends QuestionSource {
  readonly id: string;
  readonly content: QuestionContent;
}

/** The questions in the tools' records (spec §2.19, "The record"). */
export abstract class ToolQuestionsRepository {
  /**
   * Adds the question unless the tool asked too many within the hour, or used the tokens of its day,
   * looked at in that order, one at a time per tool.
   */
  abstract addWithin(
    limit: QuestionLimit,
    question: NewToolQuestion,
  ): Promise<"added" | "too-many" | "no-tokens">;
  /**
   * Adds the refusal, or counts it on the tool's last one of the same reason when that was after
   * `joinedSince` and no user had answered it.
   */
  abstract refuse(refused: RefusedQuestion, joinedSince: Date): Promise<void>;
  /**
   * Answers a question still asked, once: undefined for one answered before, asked before the
   * oldest answerable, or unknown. One asked in the background and declined is to be told.
   */
  abstract answer(
    toolId: string,
    questionId: string,
    oldest: OldestAnswerable,
    answer: QuestionAnswer,
  ): Promise<AnsweredQuestion | undefined>;
  /**
   * A question taken as put that The Office refused after all, which no longer counts toward the
   * limit. One a user allowed in the background is to be told as failed, as no call waits for it.
   */
  abstract turnToRefused(
    questionId: string,
    refusal: Pick<RefusedQuestion, "code" | "refusal" | "at">,
  ): Promise<void>;
  /** Ends a question a person was answering, to be told; its tool's id, or undefined when it ended before. */
  abstract end(questionId: string, ending: QuestionEnding, at: Date): Promise<string | undefined>;
  /** The questions that ended and whose tools aren't told yet, the first ended first. */
  abstract untold(): Promise<readonly UntoldQuestion[]>;
  abstract markTold(questionId: string): Promise<void>;
  /** The questions a person is answering, as the record has them. */
  abstract answering(): Promise<readonly { readonly id: string; readonly threadId: string }[]>;
  /** The question's Thread is gone; its tool's id, or undefined when it had none. */
  abstract forgetThread(questionId: string): Promise<string | undefined>;
  /** The tool's questions, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: QuestionPlace | undefined,
    limit: number,
  ): Promise<readonly ToolQuestionEntry[]>;
  /** Those asked first in the background after `since` that still wait, the oldest first; of one tool, or of all. */
  abstract waitingInBackground(since: Date, toolId?: string): Promise<readonly WaitingQuestion[]>;
  /** The tools behind the question: the one that asked is not among them. */
  abstract causesOf(questionId: string): Promise<readonly string[]>;
  /** Deletes those asked before `time`, but for one still answered. */
  abstract deleteBefore(time: Date): Promise<void>;
}
