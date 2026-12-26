import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ShelfToolSummary } from "@the-office/contracts";
import { Button, Card, EmptyState, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { ToolMark } from "../../shell/tool-mark.tsx";
import { NEW_TOOL_DRAFT, useAskForATool } from "./ask-for-a-tool.ts";
import { badgeOf } from "./badge-of-tool.ts";
import { Examples } from "./examples.tsx";
import { ToolBadge } from "./tool-badge.tsx";
import "./tool-shelf.css";

/** The Tool shelf (spec screens/tool-shelf.md): every tool as a tile, New tool, Examples and Removed tools. */
export function ToolShelfPage(): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.list());
  usePageHeading({ title: "Tool shelf", crumb: data && countWords(data.tools.length) });
  return (
    <div className="tool-shelf">
      {error && !data && <RefusalAlert title="The tools can't be read" error={error} />}
      {data?.tools.length === 0 && <NoToolsYet />}
      {data !== undefined && data.tools.length > 0 && <Shelf tools={data.tools} />}
      {data !== undefined && data.examples.length > 0 && <Examples examples={data.examples} />}
      {data !== undefined && data.removedCount > 0 && (
        <Link className="tool-shelf-removed" to="/tools/removed">
          Removed tools ({data.removedCount})
        </Link>
      )}
    </div>
  );
}

function countWords(count: number): string {
  return count === 1 ? "1 tool" : `${count} tools`;
}

function Shelf({ tools }: { readonly tools: readonly ShelfToolSummary[] }): ReactNode {
  return (
    <>
      <div className="tool-shelf-bar">
        <p>Small tools Agents built for you, shared by everyone here.</p>
        <NewTool />
      </div>
      <ul className="tool-shelf-grid" aria-label="Tools">
        {tools.map((tool) => (
          <li key={tool.id}>
            <ToolTile tool={tool} />
          </li>
        ))}
      </ul>
    </>
  );
}

function ToolTile({ tool }: { readonly tool: ShelfToolSummary }): ReactNode {
  return (
    <Link
      className="tool-tile"
      data-state={tool.state}
      to="/tools/$toolId"
      params={{ toolId: tool.id }}
    >
      <ToolMark tool={tool} />
      <span className="tool-tile-words">
        <b>{tool.name}</b>
        <span>{tool.whatItDoes}</span>
      </span>
      {badgeOf(tool) && (
        <span className="tool-tile-badge">
          <ToolBadge tool={tool} />
        </span>
      )}
      <span className="tool-tile-foot">
        Version {tool.versionInUse ?? tool.waitingVersion}
        {tool.backgroundState === "on" && tool.state === "on" && " · Runs in the background"}
      </span>
      <span className="tool-tile-chevron" aria-hidden="true">
        <Icon name="chevron-right" size={16} />
      </span>
    </Link>
  );
}

function NoToolsYet(): ReactNode {
  const { person } = useAskForATool();
  return (
    <Card>
      <EmptyState
        icon="wrench"
        title="No tools yet"
        description="Describe a small tool in a chat: a list you share, a converter, a page that watches something. An Agent builds it, and it stays here for everyone."
        action={<NewTool />}
      />
      {person && (
        <p className="tool-shelf-holder">
          New tool opens a chat with {person.card.name}, who holds Builds tools.
        </p>
      )}
    </Card>
  );
}

/** New tool, or while nobody with a chat holds Builds tools, whom to ask instead. */
function NewTool(): ReactNode {
  const { person, ask, asking, error, holderWithoutChat, nobodyHoldsIt } = useAskForATool();
  if (nobodyHoldsIt || holderWithoutChat) {
    return (
      <p className="tool-shelf-nobody">
        {holderWithoutChat
          ? `${holderWithoutChat.card.name} holds Builds tools, and has no chat.`
          : "Nobody holds Builds tools."}{" "}
        Ask anyone who may make tools, or choose who in{" "}
        <Link to="/settings/duties">Settings › Duties</Link>.
      </p>
    );
  }
  if (!person) return null;
  return (
    <>
      <Button
        variant="primary"
        iconLeft={<Icon name="plus" size={15} />}
        loading={asking}
        onClick={() => ask(NEW_TOOL_DRAFT)}
      >
        New tool
      </Button>
      {error && <RefusalAlert title="No new Thread" error={error} />}
    </>
  );
}
