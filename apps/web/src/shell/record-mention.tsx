import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { recordPath, type Decision, type RecordLink } from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import { createContext, useContext, type ReactNode } from "react";
import { decisionQueries } from "../api/conversations.ts";
import { installedAppQueries } from "../api/installed-apps.ts";
import { serverQueries } from "../api/servers.ts";
import { ideaQueries, initiativeQueries, taskQueries } from "../api/work.ts";
import { MENTION_KINDS } from "./mentions/mention-words.ts";
import { ToolMark } from "./tool-mark.tsx";
import { useToolOnShelf } from "./use-tool-on-shelf.ts";
import "./record-mention.css";

/**
 * Set where a mentioned Decision still waiting opens in its window instead of leading to its Task,
 * as beside the page in the chat drawer.
 */
export const OpenMentionedDecisionContext = createContext<
  ((decision: Decision) => void) | undefined
>(undefined);

/**
 * A Task, Initiative, Decision, Idea, Server, Installed app or Shelf tool mentioned in a message
 * (spec §2.4), shown as a chip linking to it in the app, named as the record is now. Until it is
 * read, or once it is gone, the words written stand. Its `data-markdown-href` is the link it was written as, which
 * copying it from the message writes back.
 */
export function RecordMention({
  link,
  written,
}: {
  readonly link: RecordLink;
  /** The link's own words in the message. */
  readonly written: ReactNode;
}): ReactNode {
  const source = recordPath(link);
  switch (link.kind) {
    case "task":
      return <TaskMention taskId={link.taskId} written={written} source={source} />;
    case "decision":
      return (
        <DecisionMention
          taskId={link.taskId}
          threadId={link.threadId}
          decisionId={link.decisionId}
          written={written}
          source={source}
        />
      );
    case "initiative":
      return (
        <InitiativeMention initiativeId={link.initiativeId} written={written} source={source} />
      );
    case "idea":
      return <IdeaMention ideaId={link.ideaId} written={written} source={source} />;
    case "server":
      return <ServerMention serverId={link.serverId} written={written} source={source} />;
    case "installed-app":
      return (
        <InstalledAppMention
          projectId={link.projectId}
          installedAppId={link.installedAppId}
          written={written}
          source={source}
        />
      );
    case "shelf-tool":
      return <ShelfToolMention toolId={link.toolId} written={written} source={source} />;
  }
}

function TaskMention({
  taskId,
  written,
  source,
}: {
  readonly taskId: string;
  readonly written: ReactNode;
  readonly source: string;
}): ReactNode {
  const title = useQuery(taskQueries.one(taskId)).data?.title;
  return (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/tasks/$taskId"
      params={{ taskId }}
      title="Task"
    >
      <Icon name={MENTION_KINDS.task.icon} size={12} />
      {title ?? shownWords(written, "task")}
    </Link>
  );
}

function DecisionMention({
  taskId,
  threadId,
  decisionId,
  written,
  source,
}: {
  readonly taskId: string;
  readonly threadId: string | undefined;
  readonly decisionId: string;
  readonly written: ReactNode;
  readonly source: string;
}): ReactNode {
  const title = useQuery(taskQueries.one(taskId)).data?.title;
  const openDecision = useContext(OpenMentionedDecisionContext);
  const unanswered = useQuery({
    ...decisionQueries.unanswered(taskId),
    enabled: openDecision !== undefined,
  }).data;
  const waiting = unanswered?.find(({ id }) => id === decisionId);
  return (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/tasks/$taskId"
      params={{ taskId }}
      search={{ ...(threadId !== undefined && { taskThread: threadId }), decision: decisionId }}
      title="Decision"
      onClick={(event) => {
        if (!waiting || !openDecision) return;
        event.preventDefault();
        openDecision(waiting);
      }}
    >
      <Icon name={MENTION_KINDS.decision.icon} size={12} />
      {title === undefined ? shownWords(written, "decision") : `Decision on ${title}`}
    </Link>
  );
}

function IdeaMention({
  ideaId,
  written,
  source,
}: {
  readonly ideaId: string;
  readonly written: ReactNode;
  readonly source: string;
}): ReactNode {
  const title = useQuery(ideaQueries.one(ideaId)).data?.title;
  return (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/work/ideas"
      search={{ idea: ideaId }}
      title="Idea"
    >
      <Icon name={MENTION_KINDS.idea.icon} size={12} />
      {title ?? shownWords(written, "idea")}
    </Link>
  );
}

function InitiativeMention({
  initiativeId,
  written,
  source,
}: {
  readonly initiativeId: string;
  readonly written: ReactNode;
  readonly source: string;
}): ReactNode {
  const name = useQuery(initiativeQueries.one(initiativeId)).data?.name;
  return (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/work/initiatives/$initiativeId"
      params={{ initiativeId }}
      title="Initiative"
    >
      <Icon name={MENTION_KINDS.initiative.icon} size={12} />
      {name ?? shownWords(written, "initiative")}
    </Link>
  );
}

function ServerMention({
  serverId,
  written,
  source,
}: {
  readonly serverId: string;
  readonly written: ReactNode;
  readonly source: string;
}): ReactNode {
  const servers = useQuery(serverQueries.list()).data;
  const name = servers?.find(({ id }) => id === serverId)?.name;
  return (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/servers/$serverId"
      params={{ serverId }}
      title="Server"
    >
      <Icon name={MENTION_KINDS.server.icon} size={12} />
      {name ?? shownWords(written, "server")}
    </Link>
  );
}

function InstalledAppMention({
  projectId,
  installedAppId,
  written,
  source,
}: {
  readonly projectId: string;
  readonly installedAppId: string;
  readonly written: ReactNode;
  readonly source: string;
}): ReactNode {
  const name = useQuery(installedAppQueries.one(installedAppId)).data?.name;
  return (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/projects/$projectId/installed-apps/$installedAppId"
      params={{ projectId, installedAppId }}
      title="Installed app"
    >
      <Icon name={MENTION_KINDS["installed-app"].icon} size={12} />
      {name ?? shownWords(written, "installed-app")}
    </Link>
  );
}

function ShelfToolMention({
  toolId,
  written,
  source,
}: {
  readonly toolId: string;
  readonly written: ReactNode;
  readonly source: string;
}): ReactNode {
  const tool = useToolOnShelf(toolId);
  return (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/tools/$toolId"
      params={{ toolId }}
      title="Tool"
    >
      {tool ? (
        <ToolMark tool={tool} size="chip" />
      ) : (
        <Icon name={MENTION_KINDS["shelf-tool"].icon} size={12} />
      )}
      {tool?.name ?? shownWords(written, "shelf-tool")}
    </Link>
  );
}

/** The words written for the link, without the `@`; a pasted URL shows as the record's kind. */
function shownWords(written: ReactNode, kind: RecordLink["kind"]): ReactNode {
  if (typeof written !== "string") return written;
  if (/^(https?:\/\/|\/)/.test(written)) return MENTION_KINDS[kind].word;
  return written.replace(/^@/, "");
}
