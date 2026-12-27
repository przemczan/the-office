import {
  SHELF_TOOL_EVENT_KINDS,
  shelfToolAccessEntry,
  type ShelfToolEventKindName as ToolEventKind,
} from "@the-office/contracts/shelf-tool-access-list";
import { isInRow, NOTHING_PICKED } from "./row-projects.js";
import type { BackgroundPart } from "./declaration.js";
import type { RequestOutcome } from "./shelf-tool-events.js";
import { runsInBackground, runsOnSchedule, type ShelfTool } from "./shelf-tool.js";
import type { ToolQuestionOutcome } from "./tool-question.js";
import { ACCESS_KEYS, type AccessKey } from "./tool-access.js";

/** What happens in The Office that a tool may be told of (spec §2.19, "Events"). */
export { SHELF_TOOL_EVENT_KINDS as TOOL_EVENT_KINDS, type ToolEventKind };

/** The one event of the clock, which the background part's schedule declares. */
export const SCHEDULE_DUE = "schedule.due" satisfies ToolEventKind;
/** What `tool.json` names among its `events`. */
export const DECLARED_EVENT_KINDS = SHELF_TOOL_EVENT_KINDS.filter((kind) => kind !== SCHEDULE_DUE);

/** The reading an event needs allowed; undefined for one about the tool's own request. */
export function accessOfEvent(kind: ToolEventKind): AccessKey | undefined {
  return ACCESS_KEYS.find((key) => shelfToolAccessEntry(key).events.includes(kind));
}

/** An event as a tool gets it: what happened to which record, never what the record holds. */
export interface ToolEvent {
  /** The same when it is given again, so a tool can tell. */
  readonly id: string;
  readonly kind: ToolEventKind;
  /** The record's id; for `request.answered` and `question.answered` that of the tool's own request or question, for `schedule.due` the tool's. */
  readonly record: string;
  readonly at: Date;
  /** The state before and after, for a change of state. */
  readonly from?: string;
  readonly to?: string;
  /** What the request was for, for `request.answered` alone. */
  readonly request?: RequestOutcome["request"];
  /** The Idea or Task the user's answer made, null for none; for a create alone. */
  readonly created?: string | null;
  /** The Idea or Task it changed, dropped or started, null for none; for those alone. */
  readonly about?: string | null;
  /** How the question ended, and the person's message when they answered; for `question.answered` alone. */
  readonly outcome?: ToolQuestionOutcome;
  readonly answer?: string;
  /** How many due times it stands for, `at` being the last; for `schedule.due` alone. */
  readonly dueTimes?: number;
}

export function isDeclaredEventKind(kind: unknown): kind is ToolEventKind {
  return DECLARED_EVENT_KINDS.some((each) => each === kind);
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

/** Whether an event that waits may still start the tool's background part, each kind by its own access. */
export function mayStartRun(
  tool: ShelfTool,
  { events, schedule }: BackgroundPart,
  event: Pick<OfficeEvent, "kind" | "projectIds">,
): boolean {
  return event.kind === SCHEDULE_DUE
    ? schedule !== null && runsOnSchedule(tool)
    : runsInBackground(tool) && mayBeTold(tool, events, event);
}
