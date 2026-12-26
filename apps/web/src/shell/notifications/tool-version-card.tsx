import { Link } from "@tanstack/react-router";
import type { NeedsYouItem } from "@the-office/contracts";
import type { ReactNode } from "react";
import { ItemCard } from "../item-card.tsx";
import { momentWords } from "../time.ts";
import { ToolMark } from "../tool-mark.tsx";
import { toolVersionWaitsWords, whyToolVersionWaits } from "./tool-version-words.ts";

/**
 * A Tool version that waits for the user (spec §2.19): what it asks for or why else it waits, and
 * Review, which opens its review on the Tool shelf.
 */
export function ToolVersionCard({
  item,
}: {
  readonly item: Extract<NeedsYouItem, { kind: "tool-version" }>;
}): ReactNode {
  const title = toolVersionWaitsWords(item);
  return (
    <ItemCard edge="decision" label={title}>
      <ToolMark tool={item.tool} size="head" />
      <div className="needs-you-item">
        <div className="needs-you-heading">
          <span className="needs-you-title">{title}</span>
          <time className="needs-you-time" dateTime={item.waitingSince} title="Made">
            {momentWords(item.waitingSince)}
          </time>
        </div>
        <p className="tool-version-why">{whyToolVersionWaits(item)}</p>
        <div>
          <Link
            className="link-button"
            to="/tools/$toolId"
            params={{ toolId: item.tool.id }}
            search={{ review: item.version }}
          >
            Review
          </Link>
        </div>
      </div>
    </ItemCard>
  );
}
