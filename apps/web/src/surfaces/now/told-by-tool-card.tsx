import type { ToolMessages } from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { ItemCard } from "../../shell/item-card.tsx";
import { useOpenToolMessage } from "../../shell/notifications/tool-message-opener.tsx";
import { siteOpenedBy, toolSpeakerWords } from "../../shell/notifications/tool-message-words.ts";
import { momentWords } from "../../shell/time.ts";
import { ToolMark } from "../../shell/tool-mark.tsx";

/**
 * What one tool told the user since they left, folded to its name and how many: its own words show
 * only once it is unfolded, each opening what the tool named. No Project filter narrows it.
 */
export function ToldByToolCard({
  told: { tool, messages },
  clock,
}: {
  readonly told: ToolMessages;
  readonly clock: Date;
}): ReactNode {
  const openToolMessage = useOpenToolMessage();
  return (
    <ItemCard edge="message" label={toolSpeakerWords(tool)}>
      <details className="now-told">
        <summary>
          <Icon name="chevron-right" size={12} />
          <ToolMark tool={tool} size="chip" />
          <span className="now-told-tool">
            {tool.name} · {messages.length}
          </span>
        </summary>
        <ul>
          {messages.map(({ id, line, opens, raisedAt }) => {
            const site = siteOpenedBy(opens);
            return (
              <li key={id}>
                <button
                  type="button"
                  className="now-told-message"
                  onClick={() => openToolMessage({ id, tool, opens })}
                >
                  <span>{line}</span>
                  {site && <span className="now-told-site">{site}</span>}
                </button>
                <time className="now-item-time" dateTime={raisedAt}>
                  {momentWords(raisedAt, clock)}
                </time>
              </li>
            );
          })}
        </ul>
      </details>
    </ItemCard>
  );
}
