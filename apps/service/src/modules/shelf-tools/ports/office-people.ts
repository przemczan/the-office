import type { AskablePerson, QuestionEnding, QuestionText } from "../domain/tool-question.js";

/** A question as its person gets it, in the name of the tool as it is called now. */
export interface QuestionToPut extends QuestionText {
  /** The question's id in the tool's record. */
  readonly id: string;
  readonly toolId: string;
  readonly toolName: string;
  readonly version: number;
  readonly roleKey: string;
  /** Whether it was asked in the background, rather than from the open page. */
  readonly inBackground: boolean;
}

/** Why nobody starts new work in a tool's Threads now, in words; undefined while they may. */
export type RefusalOfStart = (toolId: string) => Promise<string | undefined>;

/** The people of The Office, as far as a tool may ask them. */
export abstract class OfficePeople {
  /** Those a tool may put a question to now, by name: hired, with a chat, and never the Caretaker. */
  abstract askable(): Promise<readonly AskablePerson[]>;
  /** Opens the question's Thread, by the id given, where the person starts to answer. */
  abstract ask(question: QuestionToPut, threadId: string): Promise<void>;
  /** How the question of a Thread ended; "answering" while it runs, undefined without such a Thread. */
  abstract endingOf(threadId: string): Promise<QuestionEnding | "answering" | undefined>;
  /** Has every start of a Task in a Thread a tool started ask `refusal` first. */
  abstract holdStartsBy(refusal: RefusalOfStart): void;
}
