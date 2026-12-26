import type { ShelfTool } from "../domain/shelf-tool.js";
import { ToolCallRefused } from "../domain/tool-call.js";

/** The tool, its call refused unless it is on the shelf, switched on and has a version in use. */
export function runningTool(tool: ShelfTool | undefined): ShelfTool {
  if (!tool || tool.removed) return refuseGone();
  if (tool.switchedOff) throw new ToolCallRefused("switched-off", `${tool.name} is switched off.`);
  if (tool.versionInUse === null) {
    throw new ToolCallRefused("switched-off", `No version of ${tool.name} is in use yet.`);
  }
  return tool;
}

export function refuseGone(): never {
  throw new ToolCallRefused("switched-off", "This tool isn't on the shelf any more.");
}
