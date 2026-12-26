import { shelfToolCallSchema, type ShelfToolCall } from "@the-office/contracts";
import { z } from "zod";
import { cursorFrom, cursorText } from "../../../../platform/http/page-cursors.js";
import { isInstalledAppRead, type InstalledAppAnswer } from "../../domain/installed-app-read.js";
import type { TaskPlace } from "../../domain/office-read.js";
import {
  isRepositoryRead,
  type RepositoryAnswer,
  type RepositoryRead,
} from "../../domain/repository-read.js";
import type { ToolFileRead } from "../../domain/tool-file.js";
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
  if (isRepositoryCall(call)) return toRepositoryRead(call);
  if (call.call === "files.write") {
    return { ...call, content: Buffer.from(call.content, "base64") };
  }
  if (call.call !== "fetch") return call;
  const { address, method, headers, body } = call;
  return {
    call: "fetch",
    request: { address, method, headers, body: body === null ? null : Buffer.from(body, "base64") },
  };
}

type RepositoryCall = Extract<ShelfToolCall, { readonly call: `repository.${string}` }>;

function isRepositoryCall(call: ShelfToolCall): call is RepositoryCall {
  return call.call.startsWith("repository.");
}

function toRepositoryRead(call: RepositoryCall): RepositoryRead {
  if (call.call === "repository.files" || call.call === "repository.file") return call;
  const { after, ...asked } = call;
  return { ...asked, page: after === undefined ? 1 : pageFrom(after) };
}

/** A repository's page is told by its number, as GitHub counts them. */
function pageFrom(after: string): number {
  if (/^[1-9]\d{0,5}$/.test(after)) return Number(after);
  throw new ToolCallRefused("wrong-call", "The tool asked for a page of a list that isn't there.");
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
export function onTheWire(asked: ToolCall, answer: unknown): unknown {
  if (isRepositoryRead(asked)) return repositoryContent(answer as RepositoryAnswer);
  // Without the app's name, which is for the record alone.
  if (isInstalledAppRead(asked)) return (answer as InstalledAppAnswer).content;
  const { call } = asked;
  if (call === "fetch") return inBase64(answer as ToolRequestAnswer);
  if (call === "read.tasks") {
    const { tasks, next } = answer as { readonly tasks: unknown; readonly next: TaskPlace | null };
    return { tasks, next: cursorText(next ?? undefined) };
  }
  if (call === "files.read") return answer && fileInBase64(answer as ToolFileRead);
  // Whether anything was there is for the record alone.
  if (call === "files.delete") return null;
  return answer;
}

/** Without the repository's name, which is for the record alone. */
function repositoryContent({ content }: RepositoryAnswer): object {
  if ("nextPage" in content) {
    const { nextPage, ...list } = content as { readonly nextPage: number | null };
    return { ...list, next: nextPage === null ? null : String(nextPage) };
  }
  if ("file" in content) {
    const { file } = content as { readonly file: Omit<ToolFileRead, "changeTag"> | null };
    return { file: file && { ...file, bytes: Buffer.from(file.bytes).toString("base64") } };
  }
  return content;
}

function fileInBase64({ bytes, size, changeTag }: ToolFileRead) {
  return { bytes: Buffer.from(bytes).toString("base64"), size, changeTag };
}

function inBase64({ body, ...answer }: ToolRequestAnswer) {
  return { ...answer, body: Buffer.from(body).toString("base64") };
}
