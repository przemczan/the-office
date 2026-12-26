import { shelfToolCallSchema, type ShelfToolCall } from "@the-office/contracts";
import { z } from "zod";
import { cursorFrom, cursorText } from "../../../../platform/http/page-cursors.js";
import type { TaskPlace } from "../../domain/office-read.js";
import { ToolCallRefused, type ToolCall, type ToolRequestAnswer } from "../../domain/tool-call.js";

// A tool's calls and their answers as they travel, the same at the open page's end and the
// background part's.

/** The call a tool sent, whatever it sent; `ToolCallRefused` when it is none The Office knows. */
export function checkedCall(given: unknown): ToolCall {
  const { data, error } = shelfToolCallSchema.safeParse(given);
  if (error) {
    throw new ToolCallRefused(
      "wrong-call",
      `The tool made a call The Office doesn't know: ${z.prettifyError(error)}`,
    );
  }
  return toToolCall(data);
}

function toToolCall(call: ShelfToolCall): ToolCall {
  if (call.call === "create.idea") {
    const { title, notes, project } = call;
    return { call: "create", content: { record: "idea", title, notes, projectId: project } };
  }
  if (call.call === "create.task") {
    const { call: _call, project, ...task } = call;
    return { call: "create", content: { record: "task", ...task, projectId: project } };
  }
  if (call.call === "read.tasks") {
    const { after, ...asked } = call;
    return after === undefined ? asked : { ...asked, after: placeFrom(after) };
  }
  if (call.call !== "fetch") return call;
  const { address, method, headers, body } = call;
  return {
    call: "fetch",
    request: { address, method, headers, body: body === null ? null : Buffer.from(body, "base64") },
  };
}

/** Where the page before ended. A tool may send any text, so one the database can't read is refused too. */
function placeFrom(after: string): TaskPlace {
  try {
    const { at, id } = cursorFrom(after);
    if (at.getTime() > 0 && z.uuid().safeParse(id).success) return { at, id };
  } catch {
    // Refused below, as one that names no Task.
  }
  throw new ToolCallRefused("wrong-call", "The tool asked for a page of Tasks that isn't there.");
}

/** The answer in the contract's shape; as JSON its dates are ISO text. */
export function onTheWire({ call }: ToolCall, answer: unknown): unknown {
  if (call === "fetch") return inBase64(answer as ToolRequestAnswer);
  if (call === "read.tasks") {
    const { tasks, next } = answer as { readonly tasks: unknown; readonly next: TaskPlace | null };
    return { tasks, next: cursorText(next ?? undefined) };
  }
  return answer;
}

function inBase64({ body, ...answer }: ToolRequestAnswer) {
  return { ...answer, body: Buffer.from(body).toString("base64") };
}
