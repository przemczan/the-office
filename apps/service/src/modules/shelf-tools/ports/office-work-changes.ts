import type { WorkChangeContent, WorkChangeKind } from "../domain/tool-work-change.js";
import type { CreatingTool } from "./office-creates.js";

/** Work, as a tool's changes, drops and Starts reach it: the services and rules a user's own go through. */
export abstract class OfficeWorkChanges {
  /** Whether the fire alarm refuses it now: a Start under any way, the others under ASAP. */
  abstract isStoppedByAlarm(record: WorkChangeKind): Promise<boolean>;
  /** Throws `ToolCallRefused` when Work would refuse it now; it saves nothing. */
  abstract check(content: WorkChangeContent, by: CreatingTool): Promise<void>;
  /** Makes it; throws `ToolCallRefused` when a rule of Work's refuses it. */
  abstract make(content: WorkChangeContent, by: CreatingTool): Promise<void>;
}
