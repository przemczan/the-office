import { useInfiniteQuery } from "@tanstack/react-query";
import type {
  OperationEntry,
  RecordEntry,
  RecordShows,
  RunningChange,
  SettingEntry,
} from "@the-office/contracts";
import { Badge, FoldButton, Icon, SegmentedControl, TextButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { installedAppQueries } from "../../../api/installed-apps.ts";
import { rowsOf } from "../../../api/pages.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { ShowMore } from "../../../shell/show-more.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useUserName } from "../../../shell/use-user-name.ts";
import { tookWords } from "./installed-app-words.ts";
import {
  authorWords,
  byWords,
  neverRan,
  readingsLabel,
  RECORD_SHOWS,
  recordLinesOf,
  resultBadge,
  runTitle,
} from "./record-words.ts";

/** Which entries of a record show. */
export function RecordNarrowing({
  show,
  change,
}: {
  readonly show: RecordShows;
  readonly change: (show: RecordShows) => void;
}): ReactNode {
  return (
    <div className="installed-app-record-shows" role="group" aria-label="Which entries">
      <SegmentedControl
        size="sm"
        options={RECORD_SHOWS.map(({ value, label }) => ({ value, label }))}
        value={show}
        onChange={(value) => {
          const picked = RECORD_SHOWS.find((option) => option.value === value);
          if (picked) change(picked.value);
        }}
      />
    </div>
  );
}

/** `show` narrowed to nothing. */
const NOTHING_SHOWN: Readonly<Record<RecordShows, string>> = {
  all: "Nothing here yet.",
  changes: "No Restart, Back up or Update ran here yet.",
  "any-command": "No command ran here with Full access yet.",
  "status-and-logs": "Status and Logs weren't read yet.",
  settings: "Nothing here yet.",
};

/**
 * An Installed app's record, newest first, a page at a time, or its `newest` few alone; a run's row
 * opens it.
 */
export function RecordList({
  appId,
  show,
  runningChange = null,
  newest,
  onOpenRun,
}: {
  readonly appId: string;
  readonly show: RecordShows;
  /** The app's, null once it is removed. */
  readonly runningChange?: RunningChange | null;
  readonly newest?: number;
  readonly onOpenRun: (runId: string) => void;
}): ReactNode {
  const record = useInfiniteQuery(installedAppQueries.record(appId, show));
  if (record.error) return <RefusalAlert title="The record can't be read" error={record.error} />;
  if (!record.data) return null;
  const lines = recordLinesOf(rowsOf(record.data).slice(0, newest));
  if (lines.length === 0) {
    return <p className="installed-app-record-empty">{NOTHING_SHOWN[show]}</p>;
  }
  return (
    <>
      <ul className="installed-app-record">
        {lines.map((line) =>
          line.kind === "readings" ? (
            <Readings
              // Its oldest entry: newer readings join it at its top.
              key={line.entries.at(-1)?.id}
              entries={line.entries}
              onOpenRun={onOpenRun}
            />
          ) : (
            <li key={line.entry.id}>
              <Entry entry={line.entry} runningChange={runningChange} onOpenRun={onOpenRun} />
            </li>
          ),
        )}
      </ul>
      {newest === undefined && <ShowMore list={record} />}
    </>
  );
}

function Entry({
  entry,
  runningChange,
  onOpenRun,
}: {
  readonly entry: RecordEntry;
  readonly runningChange: RunningChange | null;
  readonly onOpenRun: (runId: string) => void;
}): ReactNode {
  return entry.kind === "setting" ? (
    <SettingLine entry={entry} />
  ) : (
    <RunLine entry={entry} runningChange={runningChange} onOpen={() => onOpenRun(entry.id)} />
  );
}

function RunLine({
  entry,
  runningChange = null,
  onOpen,
}: {
  readonly entry: OperationEntry;
  readonly runningChange?: RunningChange | null;
  readonly onOpen: () => void;
}): ReactNode {
  const userName = useUserName();
  const { tone, label } = resultBadge(entry, runningChange);
  return (
    <button type="button" className="installed-app-record-line is-run" onClick={onOpen}>
      <Badge size="sm" tone={tone}>
        {label}
      </Badge>
      <span className="installed-app-record-words">
        {entry.operation === "any-command" ? (
          <>
            <code className="installed-app-record-command">{entry.commandLine}</code>
            <small>{runTitle(entry)}</small>
          </>
        ) : (
          <b>{runTitle(entry)}</b>
        )}
        <small>{byWords(entry, userName)}</small>
        {entry.reason !== null && <small>{entry.reason}</small>}
      </span>
      <span className="installed-app-record-when">
        {momentWords(entry.at)}
        {entry.endedAt !== null && !neverRan(entry) && (
          <small>{tookWords(Date.parse(entry.endedAt) - Date.parse(entry.at))}</small>
        )}
      </span>
    </button>
  );
}

/** The page's own readings of Status, or a Shelf tool's, folded: how many, then each once unfolded. */
function Readings({
  entries,
  onOpenRun,
}: {
  readonly entries: readonly OperationEntry[];
  readonly onOpenRun: (runId: string) => void;
}): ReactNode {
  const userName = useUserName();
  const [unfolded, setUnfolded] = useState(false);
  const newest = entries[0];
  if (newest === undefined) return null;
  return (
    <li>
      <FoldButton
        className="installed-app-record-line"
        unfolded={unfolded}
        onClick={() => setUnfolded(!unfolded)}
      >
        <span className="installed-app-record-words">
          <b>
            {readingsLabel(entries)}, {entries.length} times
          </b>
          <small>{authorWords(newest.by, userName)}</small>
        </span>
        <span className="installed-app-record-when">{momentWords(newest.at)}</span>
      </FoldButton>
      {unfolded && (
        <ul className="installed-app-record is-inner">
          {entries.map((entry) => (
            <li key={entry.id}>
              <RunLine entry={entry} onOpen={() => onOpenRun(entry.id)} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** A longer value, or one of several lines, shows its start on one line: Notes are values too. */
const VALUE_SHOWN = 160;

function SettingLine({ entry }: { readonly entry: SettingEntry }): ReactNode {
  const userName = useUserName();
  const [whole, setWhole] = useState(false);
  const long = [entry.from, entry.to].some(isLong);
  return (
    <div className="installed-app-record-line">
      <Badge size="sm" tone="neutral">
        Setting
      </Badge>
      <span className="installed-app-record-words">
        <b>{entry.what}</b>
        <span className="installed-app-record-change">
          <SettingValue value={entry.from} whole={whole} />
          <Icon name="arrow-right" size={12} />
          <SettingValue value={entry.to} whole={whole} />
        </span>
        {long && (
          <TextButton onClick={() => setWhole(!whole)}>
            {whole ? "Show less" : "Show it whole"}
          </TextButton>
        )}
        <small>{byWords(entry, userName)}</small>
      </span>
      <span className="installed-app-record-when">{momentWords(entry.at)}</span>
    </div>
  );
}

function SettingValue({
  value,
  whole,
}: {
  readonly value: string | null;
  readonly whole: boolean;
}): ReactNode {
  if (value === null) return <small>None</small>;
  if (whole || !isLong(value)) return <code>{value}</code>;
  const start = value.replaceAll(/\s+/g, " ");
  return <code>{start.length > VALUE_SHOWN ? `${start.slice(0, VALUE_SHOWN)}…` : start}</code>;
}

function isLong(value: string | null): boolean {
  return value !== null && (value.length > VALUE_SHOWN || value.includes("\n"));
}
