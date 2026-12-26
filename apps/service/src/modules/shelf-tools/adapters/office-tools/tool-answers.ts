import type { OfficeToolResult } from "../../../engine/index.js";
import type { ShelfTool } from "../../domain/shelf-tool.js";
import { ShelfToolNotFound, ShelfToolRefused } from "../../domain/shelf-tool-refused.js";
import type { ToolThreads } from "../../ports/tool-threads.js";

/** Shows the tool's newest version as a card in the session's Thread. */
export function postVersion(
  threads: ToolThreads,
  sessionId: string,
  { id, name, lastVersion }: ShelfTool,
): Promise<void> {
  return threads.postVersion(sessionId, { toolId: id, toolName: name, version: lastVersion });
}

/** The shelf's refusals answer the Agent in words it can act on; anything else fails the call. */
export async function answered(work: () => Promise<string>): Promise<OfficeToolResult> {
  try {
    return { text: await work(), isError: false };
  } catch (error) {
    if (error instanceof ShelfToolRefused) {
      return { text: error.reasons.map((reason) => `- ${reason}`).join("\n"), isError: true };
    }
    if (error instanceof ShelfToolNotFound) return { text: error.message, isError: true };
    throw error;
  }
}
