import type { ShelfTool } from "./shelf-tool.js";
import type { AccessKey } from "./tool-access.js";

/** What happens in The Office that a tool may be told of (spec §2.19, "Events"). */
export const TOOL_EVENT_KINDS = [
  "task.created",
  "task.state-changed",
  "task.done",
  "task.dropped",
  "initiative.state-changed",
  "idea.captured",
  "idea.shaped",
  "idea.dropped",
  "request.answered",
] as const;
export type ToolEventKind = (typeof TOOL_EVENT_KINDS)[number];

/** The reading each event needs allowed; undefined for one about the tool's own request. */
export const EVENT_ACCESS: Readonly<Record<ToolEventKind, AccessKey | undefined>> = {
  "task.created": "read-tasks",
  "task.state-changed": "read-tasks",
  "task.done": "read-tasks",
  "task.dropped": "read-tasks",
  "initiative.state-changed": "read-initiatives",
  "idea.captured": "read-ideas",
  "idea.shaped": "read-ideas",
  "idea.dropped": "read-ideas",
  "request.answered": undefined,
};

/** An event as a tool gets it: what happened to which record, never what the record holds. */
export interface ToolEvent {
  /** The same when it is given again, so a tool can tell. */
  readonly id: string;
  readonly kind: ToolEventKind;
  /** The record's id; for `request.answered` that of the tool's own request. */
  readonly record: string;
  readonly at: Date;
  /** The state before and after, for a change of state. */
  readonly from?: string;
  readonly to?: string;
  /** The Idea or Task the user's answer made, null for none; for `request.answered` alone. */
  readonly created?: string | null;
}

export function isToolEventKind(kind: unknown): kind is ToolEventKind {
  return TOOL_EVENT_KINDS.some((each) => each === kind);
}

/** An event with what The Office alone knows of it. */
export interface OfficeEvent extends ToolEvent {
  /** The Projects its record is in: none for an Office-wide Idea. */
  readonly projectIds: readonly string[];
  /** The tools it came from. */
  readonly causes: readonly string[];
}

/** Whether the tool, whose version in use declared these events, may be told of this one. */
export function mayBeTold(
  { access, projects }: Pick<ShelfTool, "access" | "projects">,
  declared: readonly ToolEventKind[],
  { kind, projectIds }: Pick<OfficeEvent, "kind" | "projectIds">,
): boolean {
  const needed = EVENT_ACCESS[kind];
  if (!declared.includes(kind)) return false;
  if (needed === undefined) return true;
  return (
    access[needed] === "allowed" &&
    (projects === null || projectIds.some((id) => projects.includes(id)))
  );
}
