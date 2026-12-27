import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import type {
  ShelfTool,
  ShelfToolNotificationOpens,
  ShelfToolRecordAccess,
  ShelfToolRecordCreate,
  ShelfToolRecordEntry,
  ShelfToolRecordFiles,
  ShelfToolRecordNotification,
  ShelfToolRecordQuestion,
  ShelfToolRecordRefusedSite,
  ShelfToolRecordSecret,
  ShelfToolRecordWorkChange,
} from "@the-office/contracts";
import { EmptyState, Icon, usePhone } from "@the-office/ui";
import { useEffect, type ReactNode } from "react";
import { roleQueries } from "../../api/people.ts";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { ThreadLink } from "../../shell/conversation/thread-link.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { pageOfRecord } from "../../shell/shelf-tools/page-of-record.ts";
import { tokenCountWords } from "../../shell/shelf-tool-words.ts";
import { ShowMore } from "../../shell/show-more.tsx";
import { ToolFieldChanges } from "../../shell/tool-field-changes.tsx";
import { clockOf, dayLineWords, momentWords } from "../../shell/time.ts";
import { useOpenTool } from "./open-tool-context.ts";
import {
  allowedWords,
  answerWords,
  entriesByDay,
  entryIcon,
  entryLine,
  entryTitle,
  fileCountWords,
  givenWords,
  giverWords,
  questionEndWords,
  RECORD_NAMES,
} from "./record-words.ts";
import { RunDetails } from "./run-details.tsx";
import { WaitingRequests } from "./waiting-requests.tsx";

/**
 * The Record tab (spec screens/tool-shelf.md): what the tool did, newest first, beside the entry the
 * address names, or the newest. A phone shows the list, or that entry alone.
 */
export function ToolRecordTab(): ReactNode {
  const tool = useOpenTool();
  const { entryId } = useParams({ strict: false });
  const phone = usePhone();
  const record = useInfiniteQuery(shelfToolQueries.record(tool.id));
  const { hasNextPage, isFetching, error, fetchNextPage } = record;
  const entries = record.data?.pages.flatMap((page) => page.entries) ?? [];
  const named = entries.find(({ id }) => id === entryId);
  // The address may name one further back than was read.
  const reading = entryId !== undefined && named === undefined && hasNextPage && !error;
  useEffect(() => {
    if (reading && !isFetching) void fetchNextPage();
  }, [reading, isFetching, fetchNextPage]);

  const open = entryId === undefined && !phone ? entries[0] : named;
  const showsList = !phone || entryId === undefined;
  const showsEntry = !phone || entryId !== undefined;
  return (
    <div className="tool-tab-body">
      <WaitingRequests tool={tool} />
      {error && <RefusalAlert title="The record can't be read" error={error} />}
      {record.data &&
        (entries.length === 0 ? (
          <EmptyState
            icon="history"
            title="Nothing here yet"
            description="What the tool creates, what it is refused and its background runs show here."
          />
        ) : (
          <div className="tool-record">
            {showsList && (
              <div className="tool-record-list">
                <EntryList toolId={tool.id} entries={entries} openId={open?.id} />
                <ShowMore list={record} />
              </div>
            )}
            {showsEntry && (
              <div className="tool-record-entry">
                {phone && (
                  <Link
                    className="tool-record-back"
                    to="/tools/$toolId/record"
                    params={{ toolId: tool.id }}
                  >
                    <Icon name="chevron-left" size={14} />
                    All entries
                  </Link>
                )}
                {open ? (
                  <EntryDetails tool={tool} entry={open} />
                ) : (
                  !reading && <p className="tool-hint">This entry isn't in the record.</p>
                )}
              </div>
            )}
          </div>
        ))}
      {record.data && (
        <p className="tool-hint">Kept for 90 days; creates and changes for as long as the tool.</p>
      )}
    </div>
  );
}

function EntryList({
  toolId,
  entries,
  openId,
}: {
  readonly toolId: string;
  readonly entries: readonly ShelfToolRecordEntry[];
  readonly openId: string | undefined;
}): ReactNode {
  const roles = useQuery(roleQueries.list()).data;
  return entriesByDay(entries).map((day) => {
    const words = dayLineWords(day[0].at);
    return (
      <section key={words}>
        <h3>{words}</h3>
        <ul aria-label={words}>
          {day.map((entry) => (
            <li key={entry.id}>
              <Link
                className="tool-record-item"
                data-refused={isRefused(entry) || undefined}
                data-failed={(entry.kind === "run" && entry.state === "failed") || undefined}
                to="/tools/$toolId/record/$entryId"
                params={{ toolId, entryId: entry.id }}
                resetScroll={false}
                aria-current={entry.id === openId || undefined}
              >
                <Icon name={entryIcon(entry)} size={16} />
                <bdi>{entryTitle(entry)}</bdi>
                <time dateTime={entry.at}>{clockOf(entry.at)}</time>
                <small>{entryLine(entry, roles)}</small>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}

function EntryDetails({
  tool,
  entry,
}: {
  readonly tool: ShelfTool;
  readonly entry: ShelfToolRecordEntry;
}): ReactNode {
  switch (entry.kind) {
    case "access":
      return <AccessDetails entry={entry} />;
    case "run":
      return <RunDetails key={entry.id} tool={tool} run={entry} />;
    case "refused-site":
      return <RefusedSiteDetails entry={entry} />;
    case "create":
      return <CreateDetails entry={entry} />;
    case "files":
      return <FilesDetails entry={entry} />;
    case "notification":
      return <NotificationDetails entry={entry} />;
    case "question":
      return <QuestionDetails entry={entry} />;
    case "secret":
      return <SecretDetails entry={entry} />;
    case "work-change":
      return <WorkChangeDetails entry={entry} />;
  }
}

function isRefused(entry: ShelfToolRecordEntry): boolean {
  return (
    entry.kind === "refused-site" ||
    ((entry.kind === "create" || entry.kind === "question" || entry.kind === "work-change") &&
      entry.state === "refused")
  );
}

function NotificationDetails({
  entry,
}: {
  readonly entry: ShelfToolRecordNotification;
}): ReactNode {
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>
        <bdi>{entryTitle(entry)}</bdi>
      </h3>
      <dl className="tool-facts">
        <dt>Opens</dt>
        <dd>
          <WhatItOpens opens={entry.opens} />
        </dd>
        <dt>When</dt>
        <dd>{momentWords(entry.at)}</dd>
        <dt>Version</dt>
        <dd>{entry.version}</dd>
        <dt>Sent by</dt>
        <dd>
          {entry.openedBy === null ? "Its background part" : `The tool, open by ${entry.openedBy}`}
        </dd>
      </dl>
    </section>
  );
}

/** A record as a link; a file and an address as the tool wrote them, to read alone. */
function WhatItOpens({ opens }: { readonly opens: ShelfToolNotificationOpens }): ReactNode {
  switch (opens.kind) {
    case "tool":
      return "The tool";
    case "file":
      return (
        <>
          Its file <bdi>{opens.path}</bdi>
        </>
      );
    case "address":
      return <bdi>{opens.address}</bdi>;
    default:
      return <Link {...pageOfRecord(opens)}>{OPENED_NAMES[opens.kind]}</Link>;
  }
}

const OPENED_NAMES = {
  task: "This Task",
  idea: "This Idea",
  initiative: "This Initiative",
} as const;

function RefusedSiteDetails({ entry }: { readonly entry: ShelfToolRecordRefusedSite }): ReactNode {
  const { at, firstAt, times, version, openedBy } = entry;
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>
        <bdi>{entryTitle(entry)}</bdi>
      </h3>
      <dl className="tool-facts">
        <dt>Why it was refused</dt>
        <dd>The tool names the sites it uses, and may reach no other. Nothing was sent there.</dd>
        <dt>When</dt>
        <dd>
          {momentWords(at)}
          {times > 1 && `, the last of ${times} times since ${momentWords(firstAt)}`}
        </dd>
        <dt>Version</dt>
        <dd>{version}</dd>
        <dt>Who had it open</dt>
        <dd>{openedBy}</dd>
      </dl>
    </section>
  );
}

function AccessDetails({ entry }: { readonly entry: ShelfToolRecordAccess }): ReactNode {
  const roles = useQuery(roleQueries.list()).data;
  const given = givenWords(entry);
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>
        <bdi>{entryTitle(entry)}</bdi>
      </h3>
      <dl className="tool-facts">
        <dt>What it was given</dt>
        <dd>{given.length === 0 ? "Nothing more than it had" : given.join(", ")}</dd>
        <dt>Given by</dt>
        <dd>{giverWords(entry.givenBy, roles)}</dd>
        <dt>When</dt>
        <dd>{momentWords(entry.at)}</dd>
        <dt>Version</dt>
        <dd>{entry.version}</dd>
      </dl>
    </section>
  );
}

function SecretDetails({ entry }: { readonly entry: ShelfToolRecordSecret }): ReactNode {
  const { at, firstAt, times, version, openedBy } = entry;
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>
        <bdi>{entryTitle(entry)}</bdi>
      </h3>
      <dl className="tool-facts">
        <dt>How it was sent</dt>
        <dd>The Office added it to the request. The tool never saw it.</dd>
        <dt>When</dt>
        <dd>
          {momentWords(at)}
          {times > 1 && `, the last of ${times} times since ${momentWords(firstAt)}`}
        </dd>
        <dt>Version</dt>
        <dd>{version}</dd>
        <dt>Who had it open</dt>
        <dd>{openedBy}</dd>
      </dl>
    </section>
  );
}

function QuestionDetails({ entry }: { readonly entry: ShelfToolRecordQuestion }): ReactNode {
  const { at, firstAt, times, question, person, version, openedBy, refusal, threadId, tokens } =
    entry;
  const ended = questionEndWords(entry);
  const allowed = allowedWords(entry);
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>
        <bdi>{entryTitle(entry)}</bdi>
      </h3>
      <dl className="tool-facts">
        <dt>Person</dt>
        <dd>{person.name}</dd>
        <dt>Question</dt>
        <dd className="tool-record-question">
          {question.trim() === "" ? "It was empty" : <bdi>{question}</bdi>}
        </dd>
        {refusal !== null && (
          <>
            <dt>Why it was refused</dt>
            <dd>{refusal}</dd>
          </>
        )}
        {ended !== undefined && (
          <>
            <dt>How it went</dt>
            <dd>{ended}</dd>
            <dt>Its Thread</dt>
            <dd className="tool-record-thread">
              {threadId === null ? (
                "It is gone"
              ) : (
                <ThreadLink threadId={threadId}>Open the Thread</ThreadLink>
              )}
            </dd>
            <dt>Tokens</dt>
            <dd>{tokenCountWords(tokens)}</dd>
          </>
        )}
        <dt>When</dt>
        <dd>
          {momentWords(at)}
          {times > 1 && `, the last of ${times} times since ${momentWords(firstAt)}`}
        </dd>
        <dt>Version</dt>
        <dd>{version}</dd>
        <dt>Who had it open</dt>
        <dd>{openedBy ?? "Nobody: it ran in the background"}</dd>
        {allowed !== undefined && (
          <>
            <dt>Asked first</dt>
            <dd>{allowed}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

function FilesDetails({ entry }: { readonly entry: ShelfToolRecordFiles }): ReactNode {
  const { at, firstAt, files, version, openedBy } = entry;
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>{entryTitle(entry)}</h3>
      <dl className="tool-facts">
        <dt>In its folder</dt>
        <dd>{fileCountWords(files)}</dd>
        <dt>When</dt>
        <dd>
          {momentWords(at)}
          {firstAt !== at && `, the last change since ${momentWords(firstAt)}`}
        </dd>
        <dt>Version</dt>
        <dd>{version}</dd>
        <dt>Who had it open</dt>
        <dd>{openedBy}</dd>
      </dl>
    </section>
  );
}

function CreateDetails({ entry }: { readonly entry: ShelfToolRecordCreate }): ReactNode {
  const { record, title, recordId, refusal, times, firstAt } = entry;
  const answer = answerWords(entry);
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>
        <bdi>{entryTitle(entry)}</bdi>
      </h3>
      <dl className="tool-facts">
        <dt>{RECORD_NAMES[record]}</dt>
        <dd>
          <bdi>
            {recordId === null ? (
              title.trim() || "No title"
            ) : record === "task" ? (
              <Link to="/tasks/$taskId" params={{ taskId: recordId }}>
                {title}
              </Link>
            ) : (
              <Link to="/work/ideas" search={{ idea: recordId }}>
                {title}
              </Link>
            )}
          </bdi>
        </dd>
        {refusal !== null && (
          <>
            <dt>Why it was refused</dt>
            <dd>{refusal}</dd>
          </>
        )}
        <dt>When</dt>
        <dd>
          {momentWords(entry.at)}
          {times > 1 && `, the last of ${times} times since ${momentWords(firstAt)}`}
        </dd>
        <dt>Version</dt>
        <dd>{entry.version}</dd>
        <dt>Who had it open</dt>
        <dd>{entry.openedBy ?? "Nobody: it ran in the background"}</dd>
        {answer !== undefined && (
          <>
            <dt>Asked first</dt>
            <dd>{answer}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

function WorkChangeDetails({ entry }: { readonly entry: ShelfToolRecordWorkChange }): ReactNode {
  const { of, recordId, title, change, state, at, firstAt, times, version, openedBy, refusal } =
    entry;
  const answer = answerWords(entry);
  return (
    <section aria-label={entryTitle(entry)}>
      <h3>
        <bdi>{entryTitle(entry)}</bdi>
      </h3>
      <dl className="tool-facts">
        <dt>{RECORD_NAMES[of]}</dt>
        <dd>
          <bdi>
            {title === null ? (
              recordId
            ) : (
              <Link {...pageOfRecord({ kind: of, id: recordId })}>{title}</Link>
            )}
          </bdi>
        </dd>
        {refusal !== null && (
          <>
            <dt>Why it was refused</dt>
            <dd>{refusal}</dd>
          </>
        )}
        <dt>When</dt>
        <dd>
          {momentWords(at)}
          {times > 1 && `, the last of ${times} times since ${momentWords(firstAt)}`}
        </dd>
        <dt>Version</dt>
        <dd>{version}</dd>
        <dt>Who had it open</dt>
        <dd>{openedBy ?? "Nobody: it ran in the background"}</dd>
        {answer !== undefined && (
          <>
            <dt>Asked first</dt>
            <dd>{answer}</dd>
          </>
        )}
      </dl>
      {change && (
        <div className="tool-record-changes">
          <ToolFieldChanges
            change={change}
            before="Before"
            after={state === "made" ? "After" : "As it would be"}
          />
        </div>
      )}
    </section>
  );
}
