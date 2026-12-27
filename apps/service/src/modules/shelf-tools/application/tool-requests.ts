import { Injectable } from "@nestjs/common";
import { ToolCreates, type WaitingRequest } from "./tool-creates.js";
import { ToolQuestions, type WaitingToolQuestion } from "./tool-questions.js";
import { ToolWorkChanges, type WaitingToolWorkChange } from "./tool-work-changes.js";

/** Something a tool asked first in the background: an Idea or a Task, a change or a Start, or a question. */
export type WaitingToolRequest =
  | WaitingRequest
  | WaitingToolWorkChange
  | (Omit<WaitingToolQuestion, "content"> & {
      readonly content: { readonly record: "question" } & WaitingToolQuestion["content"];
    });

/** All that tools asked first in the background and that waits for a user, for Needs you. */
@Injectable()
export class ToolRequests {
  constructor(
    private readonly creates: ToolCreates,
    private readonly questions: ToolQuestions,
    private readonly workChanges: ToolWorkChanges,
  ) {}

  async waitingRequests(): Promise<readonly WaitingToolRequest[]> {
    const [creates, questions, workChanges] = await Promise.all([
      this.creates.waitingRequests(),
      this.questions.waitingRequests(),
      this.workChanges.waitingRequests(),
    ]);
    return [
      ...creates,
      ...workChanges,
      ...questions.map(({ content, ...question }) => ({
        ...question,
        content: { record: "question" as const, ...content },
      })),
    ];
  }
}
