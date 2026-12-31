import { useQuery } from "@tanstack/react-query";
import type { History, HistoryEntry } from "@the-office/contracts";
import { Link } from "@tanstack/react-router";
import { Alert, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ideaQueries, initiativeQueries, taskQueries } from "../../api/work.ts";
import { FoldedList } from "../../shell/folded-list.tsx";
import { CHANGE_ICONS } from "../../shell/files-spaces/files-space-words.ts";
import { dayAndClockOf } from "../../shell/time.ts";
import { filesSpaceChangeWords, historyEntryWords, historySummary } from "./history-words.ts";
import { RecordBlock } from "./record-block.tsx";
import { RecordFold } from "./record-fold.tsx";
import { useFold } from "./record-folds.ts";

/** A record's History, oldest first: a line per move between states or edit, with its time. */
export function HistoryList({ history }: { readonly history: History }): ReactNode {
  if (history.length === 0) return <p className="task-quiet">Nothing has changed yet.</p>;
  return (
    <ol className="record-history" aria-label="History">
      {history.map((entry, index) => (
        <li key={`${entry.at}-${index}`} className="task-plan">
          <HistoryEntryLine entry={entry} />{" "}
          <time className="task-quiet" dateTime={entry.at}>
            · {dayAndClockOf(entry.at)}
          </time>
          {entry.kind === "git-state-operation" && <GitStateOperationMore entry={entry} />}
          {entry.kind === "files-space-changes" && <FilesSpaceChangesMore entry={entry} />}
        </li>
      ))}
    </ol>
  );
}

/** The entry's words; the Shelf tool that made it is a link to its page. */
function HistoryEntryLine({ entry }: { readonly entry: HistoryEntry }): ReactNode {
  const words = historyEntryWords(entry);
  const tool = "tool" in entry ? entry.tool : undefined;
  if (tool === undefined) return words;
  const namedAs = `the tool ${tool.name}`;
  const start = words.indexOf(namedAs) + namedAs.length - tool.name.length;
  return (
    <>
      {words.slice(0, start)}
      <Link to="/tools/$toolId" params={{ toolId: tool.toolId }}>
        {tool.name}
      </Link>
      {words.slice(start + tool.name.length)}
    </>
  );
}

/**
 * Below a git-state operation's line: a discard's paths, folded past 20, and an interrupted one's
 * detail (a failed one's git words are on its line).
 */
function GitStateOperationMore({
  entry,
}: {
  readonly entry: Extract<HistoryEntry, { kind: "git-state-operation" }>;
}): ReactNode {
  return (
    <>
      {entry.operation === "discard-task-changes" && entry.paths.length > 0 && (
        <FoldedList
          className="record-history-paths"
          aria-label="Paths"
          items={entry.paths}
          keyOf={(path) => path}
          render={(path) => <code>{path}</code>}
        />
      )}
      {entry.outcome === "interrupted" && entry.detail !== null && (
        <p className="task-quiet">{entry.detail}</p>
      )}
    </>
  );
}

/** Below a Files space changes line: each change, its file a link to its page when it has one. */
function FilesSpaceChangesMore({
  entry,
}: {
  readonly entry: Extract<HistoryEntry, { kind: "files-space-changes" }>;
}): ReactNode {
  return (
    <FoldedList
      className="record-history-paths"
      aria-label="Changes"
      items={entry.changes}
      keyOf={(change, index) => `${index}-${change.change}`}
      render={(change) => <FilesSpaceChangeRow change={change} />}
    />
  );
}

function FilesSpaceChangeRow({
  change,
}: {
  readonly change: Extract<HistoryEntry, { kind: "files-space-changes" }>["changes"][number];
}): ReactNode {
  const words = filesSpaceChangeWords(change);
  const icon = <Icon name={CHANGE_ICONS[change.change]} size={13} />;
  // One deleted for good keeps its id, but no page shows it any more.
  if (change.entryId === null || change.change === "delete-for-good")
    return (
      <span>
        {icon} {words}
      </span>
    );
  // A new folder opens as a folder; the rest open the file's page, which sends a folder on to its own.
  return change.change === "new-folder" ? (
    <Link
      to="/files-spaces/$filesSpaceId/folders/$folderId"
      params={{ filesSpaceId: change.filesSpaceId, folderId: change.entryId }}
    >
      {icon} {words}
    </Link>
  ) : (
    <Link
      to="/files-spaces/$filesSpaceId/files/$fileId"
      params={{ filesSpaceId: change.filesSpaceId, fileId: change.entryId }}
    >
      {icon} {words}
    </Link>
  );
}

function HistoryContent({
  history,
  error,
}: {
  readonly history: History | undefined;
  readonly error: Error | null;
}): ReactNode {
  if (error)
    return (
      <Alert tone="danger" title="The History wasn't read">
        {error.message}
      </Alert>
    );
  if (history === undefined) return <p className="task-quiet">Reading…</p>;
  return <HistoryList history={history} />;
}

/** A Task's History in its tab. */
export function TaskHistory({ taskId }: { readonly taskId: string }): ReactNode {
  const history = useQuery(taskQueries.history(taskId));
  return (
    <RecordBlock icon="history" title="History">
      <HistoryContent history={history.data} error={history.error} />
    </RecordBlock>
  );
}

/** An Initiative's History, a fold of its record, folded at first. */
export function InitiativeHistory({ initiativeId }: { readonly initiativeId: string }): ReactNode {
  const fold = useFold({ kind: "initiative", id: initiativeId }, "history", false);
  const history = useQuery(initiativeQueries.history(initiativeId));
  return (
    <RecordFold fold={fold} icon="history" title="History" summary={historySummary(history.data)}>
      <HistoryContent history={history.data} error={history.error} />
    </RecordFold>
  );
}

/** An Idea card's History, read only once it is unfolded. */
export function IdeaHistory({ ideaId }: { readonly ideaId: string }): ReactNode {
  const [open, setOpen] = useState(false);
  const history = useQuery({ ...ideaQueries.history(ideaId), enabled: open });
  return (
    <details className="idea-card-history" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <Icon name="history" size={13} />
        History
      </summary>
      {open && <HistoryContent history={history.data} error={history.error} />}
    </details>
  );
}
