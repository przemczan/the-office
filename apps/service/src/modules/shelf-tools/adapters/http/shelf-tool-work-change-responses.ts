import type {
  ShelfToolChangedFields,
  ShelfToolRecordWorkChange,
  ShelfToolRequest,
  ShelfToolRequestList,
} from "@the-office/contracts";
import type { WaitingToolWorkChange } from "../../application/tool-work-changes.js";
import type {
  ChangedFields,
  WorkChangeAskedFirst,
  WorkChangeEntry,
} from "../../domain/tool-work-change.js";

export function toWorkChangeRequest({
  id,
  content,
}: Pick<WorkChangeAskedFirst, "id" | "content">): ShelfToolRequest {
  return {
    id,
    content:
      content.record === "change" ? { ...content, change: toFields(content.change) } : content,
  };
}

export function toWaitingWorkChange({
  id,
  content,
  askedAt,
  answerableUntil,
}: WaitingToolWorkChange): ShelfToolRequestList["requests"][number] {
  return {
    ...toWorkChangeRequest({ id, content }),
    askedAt: askedAt.toISOString(),
    answerableUntil: answerableUntil.toISOString(),
  };
}

export function toRecordWorkChange(entry: WorkChangeEntry): ShelfToolRecordWorkChange {
  const { openedBy, at, firstAt, answered, change, ...made } = entry;
  return {
    ...made,
    kind: "work-change",
    change: change && toFields(change),
    openedBy: openedBy?.name ?? null,
    at: at.toISOString(),
    firstAt: firstAt.toISOString(),
    answered: answered && { by: answered.by.name, at: answered.at.toISOString() },
  };
}

function toFields({ tags, ...change }: ChangedFields): ShelfToolChangedFields {
  return { ...change, ...(tags && { tags: { from: [...tags.from], to: [...tags.to] } }) };
}
