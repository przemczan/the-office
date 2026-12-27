import { Injectable } from "@nestjs/common";
import { ToolCreates, type WaitingRequest } from "./tool-creates.js";
import { ToolQuestions, type WaitingToolQuestion } from "./tool-questions.js";

/** Something a tool asked first in the background: an Idea or a Task, or a question to a person. */
export type WaitingToolRequest =
  | WaitingRequest
  | (Omit<WaitingToolQuestion, "content"> & {
      readonly content: { readonly record: "question" } & WaitingToolQuestion["content"];
    });

/** All that tools asked first in the background and that waits for a user, for Needs you. */
@Injectable()
export class ToolRequests {
  constructor(
    private readonly creates: ToolCreates,
    private readonly questions: ToolQuestions,
  ) {}

  async waitingRequests(): Promise<readonly WaitingToolRequest[]> {
    const [creates, questions] = await Promise.all([
      this.creates.waitingRequests(),
      this.questions.waitingRequests(),
    ]);
    return [
      ...creates,
      ...questions.map(({ content, ...question }) => ({
        ...question,
        content: { record: "question" as const, ...content },
      })),
    ];
  }
}
