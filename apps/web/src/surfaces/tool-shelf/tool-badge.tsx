import type { ShelfToolSummary } from "@the-office/contracts";
import { Badge } from "@the-office/ui";
import type { ReactNode } from "react";

/** The one thing to know of a tool, on its tile and its head: that a version waits comes first. */
export function ToolBadge({
  tool: { state, waitingVersion },
}: {
  readonly tool: Pick<ShelfToolSummary, "state" | "waitingVersion">;
}): ReactNode {
  if (waitingVersion !== null) {
    return (
      <Badge size="sm" tone="warning">
        Waits for you
      </Badge>
    );
  }
  return state === "switched-off" && <Badge size="sm">Switched off</Badge>;
}
