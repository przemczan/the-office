import { Badge } from "@the-office/ui";
import type { ReactNode } from "react";
import { badgeOf, type BadgedTool } from "./badge-of-tool.ts";

/** What there is to know of a tool, on its tile and its head; nothing for one that is as usual. */
export function ToolBadge({ tool }: { readonly tool: BadgedTool }): ReactNode {
  const badge = badgeOf(tool);
  return (
    badge && (
      <Badge size="sm" tone={badge.tone}>
        {badge.words}
      </Badge>
    )
  );
}
