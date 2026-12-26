import type { ShelfToolSummary } from "@the-office/contracts";

export type BadgedTool = Pick<ShelfToolSummary, "state" | "waitingVersion" | "backgroundState">;

export interface ToolBadgeWords {
  readonly words: string;
  readonly tone: "warning" | "danger" | "neutral";
}

/** The one thing to know of a tool: that a version waits comes first, then a stop. */
export function badgeOf({
  state,
  waitingVersion,
  backgroundState,
}: BadgedTool): ToolBadgeWords | undefined {
  if (waitingVersion !== null) return { words: "Waits for you", tone: "warning" };
  if (backgroundState === "stopped") return { words: "Background stopped", tone: "danger" };
  if (state === "switched-off") return { words: "Switched off", tone: "neutral" };
  return undefined;
}
