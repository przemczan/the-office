import {
  SHELF_TOOL_EVENT_KINDS,
  shelfToolAccessEntry,
  type ShelfToolEventKindName as ToolEventKind,
} from "@the-office/contracts/shelf-tool-access-list";
import { isInRow, NOTHING_PICKED } from "./row-projects.js";
import type { ShelfTool } from "./shelf-tool.js";
import { ACCESS_KEYS, type AccessKey } from "./tool-access.js";

/** What happens in The Office that a tool may be told of (spec §2.19, "Events"). */
export { SHELF_TOOL_EVENT_KINDS as TOOL_EVENT_KINDS, type ToolEventKind };

/** The reading an event needs allowed; undefined for one about the tool's own request. */
export function accessOfEvent(kind: ToolEventKind): AccessKey | undefined {
  return ACCESS_KEYS.find((key) => shelfToolAccessEntry(key).events.includes(kind));
}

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
  return SHELF_TOOL_EVENT_KINDS.some((each) => each === kind);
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
  const needed = accessOfEvent(kind);
  if (!declared.includes(kind)) return false;
  if (needed === undefined) return true;
  return access[needed] === "allowed" && isInRow(projects[needed] ?? NOTHING_PICKED, projectIds);
}
