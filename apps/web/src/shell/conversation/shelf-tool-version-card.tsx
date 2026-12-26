import { Link } from "@tanstack/react-router";
import type { Message } from "@the-office/contracts";
import { Badge, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { MENTION_KINDS } from "../mentions/mention-words.ts";
import { filesChangedWords } from "../shelf-tool-words.ts";
import { ToolMark } from "../tool-mark.tsx";
import { useToolOnShelf } from "../use-tool-on-shelf.ts";
import "./conversation.css";

type ShelfToolVersionMessage = Extract<Message, { kind: "shelf-tool-version" }>;

/**
 * A version of a Shelf tool the person made in the chat (spec §2.19), as the shelf holds it now.
 * A tool no longer there, or a version no longer kept, shows by the name and number it had.
 */
export function ShelfToolVersionCard({
  card,
}: {
  readonly card: ShelfToolVersionMessage;
}): ReactNode {
  const tool = useToolOnShelf(card.toolId);
  const version = tool?.versions.find(({ number }) => number === card.version);
  const waits = tool?.waitingVersion === card.version;
  return (
    <section
      className="message chat-card"
      data-waits={waits || undefined}
      aria-label={`The tool ${card.toolName}`}
    >
      <div className="chat-card-head">
        {tool ? (
          <ToolMark tool={tool} size="head" />
        ) : (
          <Icon name={MENTION_KINDS["shelf-tool"].icon} size={16} />
        )}
        <div className="chat-card-text">
          <span className="chat-card-title">{tool?.name ?? card.toolName}</span>
          <span className="chat-card-sub">
            Version {card.version}
            {version && ` · ${filesChangedWords(version.filesChanged)}`}
          </span>
        </div>
        {tool?.versionInUse === card.version && <Badge tone="success">In use</Badge>}
        {waits && <Badge tone="warning">Waits for you</Badge>}
      </div>
      {tool && (
        <div className="proposal-foot">
          {version && <span>{version.changed}</span>}
          {waits && (
            <Link
              className="proposal-link"
              to="/tools/$toolId"
              params={{ toolId: tool.id }}
              search={{ review: card.version }}
            >
              Review
            </Link>
          )}
          {!(waits && tool.versionInUse === null) && (
            <Link
              className={waits ? undefined : "proposal-link"}
              to="/tools/$toolId"
              params={{ toolId: tool.id }}
            >
              {waits ? `Open version ${tool.versionInUse}` : "Open"}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
