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

/** All that tools asked: what waits for a user, for Needs you, and what the last stop left. */
@Injectable()
export class ToolRequests {
  constructor(
    private readonly creates: ToolCreates,
    private readonly questions: ToolQuestions,
    private readonly workChanges: ToolWorkChanges,
  ) {}

  /**
   * As The Office starts, before any request reaches it: ends what its stop cut short, and tells the
   * tools how what they asked ended. One kind that fails keeps none of the others back.
   */
  async settle(): Promise<void> {
    const settled = await Promise.allSettled([
      this.questions.settle(),
      this.creates.settle(),
      this.workChanges.settle(),
    ]);
    const reasons = settled.flatMap((each): unknown[] =>
      each.status === "rejected" ? [each.reason] : [],
    );
    if (reasons.length > 0) throw new AggregateError(reasons, reasons.map(String).join(" "));
  }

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
