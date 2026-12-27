import type { NeedsYouItem, Role } from "@the-office/contracts";
import type { ReactNode } from "react";
import { ThreadLink } from "../conversation/thread-link.tsx";
import { ItemCard } from "../item-card.tsx";
import { momentWords } from "../time.ts";

/**
 * A Decision or a held call in a Thread a tool started (spec §2.19.1, "Off limits to every tool"),
 * answered there, as nobody may have the Thread open.
 */
export function ToolThreadDecisionCard({
  item: { roleKey, threadId, tool, waitingSince },
  roles,
}: {
  readonly item: Extract<NeedsYouItem, { kind: "tool-thread-decision" }>;
  readonly roles: readonly Role[] | undefined;
}): ReactNode {
  const person = roles?.find(({ key }) => key === roleKey)?.card.name ?? roleKey;
  const title = `In a Thread the tool ${tool.name} started with ${person}`;
  return (
    <ItemCard edge="decision" label={title}>
      <div className="needs-you-item">
        <div className="needs-you-heading">
          <span className="needs-you-title">{title}</span>
          <time className="needs-you-time" dateTime={waitingSince} title="Asked">
            {momentWords(waitingSince)}
          </time>
        </div>
        <div className="needs-you-thread-link">
          <ThreadLink threadId={threadId}>Open the Thread</ThreadLink>
        </div>
      </div>
    </ItemCard>
  );
}
