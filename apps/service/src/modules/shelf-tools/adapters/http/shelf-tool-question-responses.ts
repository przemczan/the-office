import type {
  ShelfToolRecordQuestion,
  ShelfToolRequest,
  ShelfToolRequestList,
  ShelfToolTokensToday,
} from "@the-office/contracts";
import type { WaitingToolQuestion } from "../../application/tool-questions.js";
import type { TokensToday } from "../../application/tool-tokens.js";
import type { QuestionAskedFirst, ToolQuestionEntry } from "../../domain/tool-question.js";

export function toQuestionRequest({
  id,
  content,
}: Pick<QuestionAskedFirst, "id" | "content">): ShelfToolRequest {
  return { id, content: { record: "question", ...content } };
}

export function toWaitingQuestion({
  id,
  content,
  askedAt,
  answerableUntil,
}: WaitingToolQuestion): ShelfToolRequestList["requests"][number] {
  return {
    ...toQuestionRequest({ id, content }),
    askedAt: askedAt.toISOString(),
    answerableUntil: answerableUntil.toISOString(),
  };
}

export function toRecordQuestion(entry: ToolQuestionEntry): ShelfToolRecordQuestion {
  const { openedBy, at, firstAt, allowed, ...question } = entry;
  return {
    ...question,
    kind: "question",
    openedBy: openedBy?.name ?? null,
    at: at.toISOString(),
    firstAt: firstAt.toISOString(),
    allowed: allowed && { by: allowed.by.name, at: allowed.at.toISOString() },
  };
}

export function toTokensToday({ used, resetsAt, usedBy }: TokensToday): ShelfToolTokensToday {
  return {
    used,
    resetsAt: resetsAt.toISOString(),
    usedBy: usedBy.map((entry) => {
      const { tokens, startedEarlier } = entry;
      const counted = { tokens, startedAt: entry.startedAt.toISOString(), startedEarlier };
      if (entry.kind === "task") {
        return { kind: "task", taskId: entry.taskId, title: entry.title, ...counted };
      }
      const { questionId, question, roleKey, threadId } = entry;
      return { kind: "question", questionId, question, roleKey, threadId, ...counted };
    }),
  };
}
