import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ShelfTool, ShelfToolRecordRun, ShelfToolRunEvent } from "@the-office/contracts";
import { Alert } from "@the-office/ui";
import type { ReactNode } from "react";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { AskForAFix } from "./ask-for-a-fix.tsx";
import { fileCountWords } from "./record-words.ts";
import {
  eventLine,
  eventName,
  notGivenLines,
  readWords,
  requestsWords,
  runTimeWords,
  runTitle,
  triesWords,
} from "./run-words.ts";

/**
 * Everything about one background run (spec screens/tool-shelf.md, "Record tab"): what the record's
 * list has of it at once, then all its events and what it logged once it is read whole.
 */
export function RunDetails({
  tool,
  run: listed,
}: {
  readonly tool: ShelfTool;
  readonly run: ShelfToolRecordRun;
}): ReactNode {
  const { data: whole, error } = useQuery(shelfToolQueries.run(tool.id, listed.id));
  const run = whole ?? listed;
  const title = runTitle(run);
  const notGiven = notGivenLines(run);
  const changedFiles = fileCountWords(run.files);
  return (
    <section aria-label={title} className="tool-run">
      <h3>{title}</h3>
      {run.error && <RunError error={run.error} />}
      <dl className="tool-facts">
        <dt>When</dt>
        <dd>{runTimeWords(run)}</dd>
        <dt>Version</dt>
        <dd>{run.version}</dd>
        <dt>What set it off</dt>
        <dd>
          <RunEvents toolId={tool.id} run={run} />
        </dd>
        <dt>What it read</dt>
        <dd>{readWords(run)}</dd>
        <dt>Internet</dt>
        <dd>
          {run.requests.length === 0 ? (
            "Nothing"
          ) : (
            <ul className="tool-run-lines">
              {run.requests.map((site) => (
                <li key={site.site}>
                  <bdi>{site.site}</bdi>, {requestsWords(site)}
                </li>
              ))}
            </ul>
          )}
        </dd>
        {run.secrets.length > 0 && (
          <>
            <dt>Secrets used</dt>
            <dd>
              <ul className="tool-run-lines">
                {run.secrets.map(({ name, site, requests }) => (
                  <li key={`${name} ${site}`}>
                    <bdi>{name}</bdi> for <bdi>{site}</bdi>,{" "}
                    {requests === 1 ? "1 request" : `${requests} requests`}
                  </li>
                ))}
              </ul>
            </dd>
          </>
        )}
        {changedFiles !== "" && (
          <>
            <dt>Its files</dt>
            <dd>{changedFiles}</dd>
          </>
        )}
        {run.events.length > 0 && run.events.length === run.eventCount && (
          <>
            <dt>Tries</dt>
            <dd>{triesWords(run.events)}</dd>
          </>
        )}
        {notGiven.length > 0 && (
          <>
            <dt>Events not given</dt>
            <dd>
              <ul className="tool-run-lines">
                {notGiven.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </dd>
          </>
        )}
      </dl>
      {error && <RefusalAlert title="What it logged can't be read" error={error} />}
      {whole && <RunLog log={whole.log} leftOut={whole.logLinesLeftOut} />}
      {run.state === "failed" && (
        <AskForAFix
          tool={tool}
          hint="The Agent reads this record itself, so there is nothing to copy."
        />
      )}
    </section>
  );
}

function RunError({
  error: { message, file, line },
}: {
  readonly error: NonNullable<ShelfToolRecordRun["error"]>;
}): ReactNode {
  return (
    <Alert tone="danger" title={<bdi>{message}</bdi>}>
      {file !== null && (
        <>
          <code>{file}</code>
          {line !== null && `, line ${line}`}
        </>
      )}
    </Alert>
  );
}

function RunEvents({
  toolId,
  run: { events, eventCount },
}: {
  readonly toolId: string;
  readonly run: ShelfToolRecordRun;
}): ReactNode {
  const notShown = eventCount - events.length;
  return (
    <ul className="tool-run-lines tool-run-events" aria-label="What set it off">
      {events.map((event) => (
        <li key={event.id}>
          <EventLink toolId={toolId} event={event} />, {eventLine(event)}
        </li>
      ))}
      {notShown > 0 && <li>and {notShown} more</li>}
    </ul>
  );
}

/** The event's name, as a link to its record. */
function EventLink({
  toolId,
  event,
}: {
  readonly toolId: string;
  readonly event: ShelfToolRunEvent;
}): ReactNode {
  const { kind, record } = event;
  const name = eventName(event);
  switch (kind) {
    case "task.created":
    case "task.state-changed":
    case "task.done":
    case "task.dropped":
      return (
        <Link to="/tasks/$taskId" params={{ taskId: record }}>
          {name}
        </Link>
      );
    case "initiative.state-changed":
      return (
        <Link to="/work/initiatives/$initiativeId" params={{ initiativeId: record }}>
          {name}
        </Link>
      );
    case "idea.captured":
    case "idea.shaped":
    case "idea.dropped":
      return (
        <Link to="/work/ideas" search={{ idea: record }}>
          {name}
        </Link>
      );
    case "schedule.due":
      return name;
    case "request.answered":
    case "question.answered":
      // The tool's own request or question is an entry in this record.
      return (
        <Link to="/tools/$toolId/record/$entryId" params={{ toolId, entryId: record }}>
          {name}
        </Link>
      );
  }
}

/** What the tool logged, as plain text: its words may come from the internet. */
function RunLog({
  log,
  leftOut,
}: {
  readonly log: readonly string[];
  readonly leftOut: number;
}): ReactNode {
  return (
    <div className="tool-run-log">
      <h4>What it logged</h4>
      {log.length === 0 ? (
        <p className="tool-hint">Nothing</p>
      ) : (
        <pre tabIndex={0} aria-label="What it logged">
          {log.join("\n")}
        </pre>
      )}
      {leftOut > 0 && (
        <p className="tool-hint">
          {leftOut === 1 ? "1 more line wasn't kept." : `${leftOut} more lines weren't kept.`}
        </p>
      )}
    </div>
  );
}
