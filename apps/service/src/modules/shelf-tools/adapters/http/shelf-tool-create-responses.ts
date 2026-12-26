import type {
  ShelfToolCallRefused,
  ShelfToolCreateRequest,
  ShelfToolRecordCreate,
  ShelfToolRequestList,
} from "@the-office/contracts";
import { ToolCallRefused } from "../../domain/tool-call.js";
import {
  answerableUntil,
  type CreateAskedFirst,
  type ToolCreateEntry,
  type WaitingCreate,
} from "../../domain/tool-create.js";

/** What `work` answers, or its refusal, which is an answer too, for the tool to read. */
export async function outcomeOf<Response>(
  work: () => Promise<Response>,
): Promise<Response | ShelfToolCallRefused> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof ToolCallRefused)) throw error;
    return { refusal: { code: error.code, message: error.message } };
  }
}

export function toCreateRequest({ id, content }: CreateAskedFirst): ShelfToolCreateRequest {
  return {
    id,
    content: content.record === "idea" ? content : { ...content, tags: [...content.tags] },
  };
}

export function toWaitingRequest({
  id,
  content,
  askedAt,
}: WaitingCreate): ShelfToolRequestList["requests"][number] {
  return {
    ...toCreateRequest({ id, content }),
    askedAt: askedAt.toISOString(),
    answerableUntil: answerableUntil(askedAt).toISOString(),
  };
}

export function toRecordCreate(entry: ToolCreateEntry): ShelfToolRecordCreate {
  const { openedBy, at, firstAt, answered, ...create } = entry;
  return {
    ...create,
    kind: "create",
    openedBy: openedBy?.name ?? null,
    at: at.toISOString(),
    firstAt: firstAt.toISOString(),
    answered: answered && { by: answered.by.name, at: answered.at.toISOString() },
  };
}
