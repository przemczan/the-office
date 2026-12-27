import { Injectable } from "@nestjs/common";
import { ToolDayLimit, ToolQuestionThreads } from "../../../conversations/index.js";
import type { AskablePerson, QuestionEnding } from "../../domain/tool-question.js";
import {
  OfficePeople,
  type QuestionToPut,
  type RefusalOfStart,
} from "../../ports/office-people.js";

@Injectable()
export class ConversationsOfficePeople extends OfficePeople {
  constructor(
    private readonly questions: ToolQuestionThreads,
    private readonly dayLimit: ToolDayLimit,
  ) {
    super();
  }

  holdStartsBy(refusal: RefusalOfStart): void {
    this.dayLimit.limitWith(refusal);
  }

  async askable(): Promise<readonly AskablePerson[]> {
    return (await this.questions.people())
      .map(({ roleKey, name }) => ({ roleKey, name }))
      .toSorted((one, other) => one.name.localeCompare(other.name));
  }

  async ask(question: QuestionToPut, threadId: string): Promise<void> {
    await this.questions.ask(question, threadId);
  }

  async endingOf(threadId: string): Promise<QuestionEnding | "answering" | undefined> {
    const ending = await this.questions.endingOf(threadId);
    if (ending === undefined || ending === "answering") return ending;
    return { outcome: ending.outcome, answer: ending.answer?.text };
  }
}
