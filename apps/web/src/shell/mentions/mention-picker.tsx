import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Home, OpenPage } from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { decisionQueries } from "../../api/conversations.ts";
import { filesSpaceQueries } from "../../api/files.ts";
import { projectQueries } from "../../api/projects.ts";
import { ideaQueries, initiativeQueries, taskQueries, useEveryTask } from "../../api/work.ts";
import { OpenPageChip } from "../open-page-chip.tsx";
import {
  fileMentionables,
  FILES_GROUP,
  matchingMentionables,
  MENTION_PICKER_NAME,
  MENTION_KINDS,
  mentionables,
  mentionQueryAt,
  offersOpenPage,
  OPEN_PAGE_MENTION,
  withMentionLinks,
  type FileMentionable,
  type Mentionable,
  type MentionQuery,
  type PickedMention,
} from "./mention-words.ts";
import "./mentions.css";

/** What a field wires in to mention records, and the picker it shows by it. */
export interface Mentions {
  readonly onCaret: (field: HTMLTextAreaElement) => void;
  readonly onKeyDownFirst: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** Types an `@` at the caret, as the `@` button does, and opens the picker. */
  readonly start: () => void;
  /** The draft as sent: each record picked still in it, linked to its page. */
  readonly linked: (draft: string) => string;
  /** What was picked so far, for a draft kept to go on with later. */
  readonly picked: readonly PickedMention[];
  /** Forgets the records picked, once the message is sent. */
  readonly clear: () => void;
  readonly picker: ReactNode;
}

/** What the picker offers: the page open beside the chat drawer, a record, or a file or folder. */
type PickerEntry =
  { readonly kind: "open-page"; readonly page: OpenPage } | Mentionable | FileMentionable;

/** What a field's mentions know of where it is written. */
export interface MentionsOptions {
  /** The page open beside the chat drawer, which the picker offers first (spec §2.4). */
  readonly openPage?: OpenPage | undefined;
  /** The Projects of the work it is written in, whose Project spaces' files come first. */
  readonly projectIds?: readonly string[] | undefined;
  /** What the text it starts with already mentions. */
  readonly startingPicked?: readonly PickedMention[] | undefined;
}

/**
 * Mentions in a field (prototypes/app/conversation.js, the @ picker), the chat's composer or a Task's
 * Description: typing `@` offers the Tasks, Initiatives, open Decisions and Ideas whose words match,
 * then the files and folders of the Files spaces whose names hold it, those in the work's Project
 * spaces first; arrows move, Enter or Tab picks, Esc closes. The text shows `@` and the name; the
 * text sent or saved links it to its page. Given the Open page, as the chat drawer's composer is,
 * the picker offers it first, written `@open page` (spec §2.4).
 */
export function useMentions(
  draft: string,
  setDraft: (draft: string) => void,
  { openPage, projectIds = [], startingPicked = [] }: MentionsOptions = {},
): Mentions {
  const field = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<MentionQuery>();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(startingPicked);
  const { records, loading: readingRecords } = useMentionables(query !== undefined);
  const { files, searching } = useFileMentionables(query?.query, projectIds);
  const loading = readingRecords || searching;
  const recordsShown: readonly PickerEntry[] =
    query === undefined
      ? []
      : [
          ...(openPage && offersOpenPage(query.query)
            ? [{ kind: "open-page" as const, page: openPage }]
            : []),
          ...matchingMentionables(records, query.query),
        ];
  const shown: readonly PickerEntry[] = query === undefined ? [] : [...recordsShown, ...files];
  const pickedNames = [
    ...(openPage ? [OPEN_PAGE_MENTION] : []),
    ...picked.map(({ label }) => label),
  ];

  const follow = (element: HTMLTextAreaElement): void => {
    field.current = element;
    const typing = mentionQueryAt(element.value, element.selectionStart);
    // A record just picked is followed by its name: typing on after it isn't a new query.
    const pickedOne =
      typing && pickedNames.some((name) => `${typing.query} `.startsWith(`${name} `));
    setQuery(pickedOne ? undefined : typing);
    if (typing?.query !== query?.query) setIndex(0);
  };

  /** Writes the draft here, then puts the caret at `caret` once the field shows it. */
  const writeDraft = (
    text: string,
    caret: number,
    then?: (element: HTMLTextAreaElement) => void,
  ): void => {
    setDraft(text);
    requestAnimationFrame(() => {
      const element = field.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(caret, caret);
      then?.(element);
    });
  };

  const pick = (entry: PickerEntry | undefined): void => {
    const element = field.current;
    if (!entry || !element || !query) return;
    const name = `@${entry.kind === "open-page" ? OPEN_PAGE_MENTION : entry.label} `;
    const before = draft.slice(0, query.start);
    writeDraft(
      `${before}${name}${draft.slice(element.selectionStart)}`,
      before.length + name.length,
    );
    if (entry.kind !== "open-page") {
      const { label, path } = entry;
      setPicked((earlier) => [...earlier, { label, path }]);
    }
    setQuery(undefined);
  };

  const onKeyDownFirst = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (query === undefined || event.nativeEvent.isComposing) return false;
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move !== undefined && shown.length > 0) {
      setIndex((current) => (current + move + shown.length) % shown.length);
    } else if ((event.key === "Enter" || event.key === "Tab") && shown.length > 0) {
      pick(shown[index]);
    } else if (event.key === "Escape") {
      // The picker is the innermost thing open: Esc closes it, not the chat around it.
      event.stopPropagation();
      setQuery(undefined);
    } else {
      return false;
    }
    event.preventDefault();
    return true;
  };

  const start = (): void => {
    const element = field.current;
    const at = element?.selectionStart ?? draft.length;
    const typed = at > 0 && !/\s/.test(draft[at - 1] ?? "") ? " @" : "@";
    writeDraft(
      `${draft.slice(0, at)}${typed}${draft.slice(element?.selectionEnd ?? at)}`,
      at + typed.length,
      follow,
    );
  };

  return {
    onCaret: follow,
    onKeyDownFirst,
    start,
    linked: (text) =>
      withMentionLinks(
        text,
        picked.filter(({ label }) => text.includes(`@${label}`)),
      ),
    picked,
    clear: () => setPicked([]),
    picker: query !== undefined && (
      <MentionPicker
        query={query.query}
        records={recordsShown}
        files={files}
        index={index}
        loading={loading}
        onPick={pick}
      />
    ),
  };
}

/** The Tasks, Initiatives, open Decisions and Ideas, read once the picker first opens. */
function useMentionables(open: boolean): {
  readonly records: Mentionable[];
  readonly loading: boolean;
} {
  const tasks = useEveryTask({ enabled: open });
  const initiatives = useQuery({ ...initiativeQueries.list(), enabled: open });
  const decisions = useQuery({ ...decisionQueries.open(), enabled: open });
  const ideas = useQuery({ ...ideaQueries.list(), enabled: open });
  return {
    records: mentionables(
      tasks.data ?? [],
      initiatives.data ?? [],
      decisions.data ?? [],
      ideas.data ?? [],
    ),
    loading: tasks.isPending || initiatives.isPending || decisions.isPending || ideas.isPending,
  };
}

/**
 * The files and folders whose names hold the query, from the index, read once a Files space exists;
 * none while the query is empty. `searching` while the Files spaces or the query's first matches
 * are read, so the picker doesn't say nothing matches before they are.
 */
function useFileMentionables(
  query: string | undefined,
  projectIds: readonly string[],
): { readonly files: FileMentionable[]; readonly searching: boolean } {
  const open = query !== undefined;
  const words = query?.trim() ?? "";
  const filesSpaces = useQuery({ ...filesSpaceQueries.list(), enabled: open });
  const anyFilesSpace = (filesSpaces.data?.length ?? 0) > 0;
  const hits = useQuery({
    ...filesSpaceQueries.search(words),
    enabled: anyFilesSpace && words !== "",
    // The rows stay while the next letter's matches are read.
    placeholderData: keepPreviousData,
  });
  const projects = useQuery({
    ...projectQueries.list(),
    enabled: anyFilesSpace && words !== "" && projectIds.length > 0,
  });
  const searching =
    open && words !== "" && (filesSpaces.isPending || (anyFilesSpace && hits.isPending));
  if (!anyFilesSpace || words === "" || !hits.data) return { files: [], searching };
  const projectSpaces = (projects.data ?? []).flatMap(({ id, projectSpace }) =>
    projectSpace !== null && projectIds.includes(id) ? [projectSpace] : [],
  );
  return { files: fileMentionables(hits.data, projectSpaces), searching };
}

/** The Projects of the work a Thread is in: its Task's, or its Initiative's; none in a chat. */
export function useWorkProjectIds(home: Home | undefined): readonly string[] {
  const taskId = home?.kind === "task" ? home.taskId : undefined;
  const initiativeId = home?.kind === "initiative" ? home.initiativeId : undefined;
  const task = useQuery({ ...taskQueries.one(taskId ?? ""), enabled: taskId !== undefined });
  const initiative = useQuery({
    ...initiativeQueries.one(initiativeId ?? ""),
    enabled: initiativeId !== undefined,
  });
  if (taskId !== undefined) return task.data ? [task.data.projectId] : [];
  if (initiativeId !== undefined) return initiative.data?.projectIds ?? [];
  return [];
}

function MentionPicker({
  query,
  records,
  files,
  index,
  loading,
  onPick,
}: {
  readonly query: string;
  readonly records: readonly PickerEntry[];
  readonly files: readonly FileMentionable[];
  readonly index: number;
  readonly loading: boolean;
  readonly onPick: (entry: PickerEntry) => void;
}): ReactNode {
  const id = useId();
  const filesId = useId();
  if (records.length === 0 && files.length === 0) {
    return (
      <div className="mention-picker" role="status">
        <p className="mention-none">
          {loading ? "Reading The Office's records…" : `Nothing matches “${query}”.`}
        </p>
      </div>
    );
  }
  return (
    <div className="mention-picker">
      <p className="mention-picker-title" id={id}>
        {MENTION_PICKER_NAME}
      </p>
      <ul role="listbox" aria-labelledby={id}>
        {records.map((entry, at) => (
          <PickerOption key={keyOf(entry)} on={at === index} entry={entry} onPick={onPick} />
        ))}
        {files.length > 0 && (
          <li role="presentation" className="mention-picker-group">
            {/* A listbox owns options and groups alone: the heading is the group's, as its label. */}
            <ul role="group" aria-labelledby={filesId}>
              <li role="presentation" className="mention-picker-title" id={filesId}>
                {FILES_GROUP}
              </li>
              {files.map((entry, at) => (
                <PickerOption
                  key={entry.path}
                  on={records.length + at === index}
                  entry={entry}
                  onPick={onPick}
                />
              ))}
            </ul>
          </li>
        )}
      </ul>
    </div>
  );
}

function keyOf(entry: PickerEntry): string {
  return entry.kind === "open-page" ? "open-page" : entry.path;
}

function PickerOption({
  entry,
  on,
  onPick,
}: {
  readonly entry: PickerEntry;
  readonly on: boolean;
  readonly onPick: (entry: PickerEntry) => void;
}): ReactNode {
  return (
    <li
      role="option"
      aria-selected={on}
      className={on ? "on" : undefined}
      // mousedown, not click: the field keeps its focus and caret while a record is picked.
      onMouseDown={(event) => {
        event.preventDefault();
        onPick(entry);
      }}
    >
      <OptionWords entry={entry} />
    </li>
  );
}

function OptionWords({ entry }: { readonly entry: PickerEntry }): ReactNode {
  switch (entry.kind) {
    case "open-page":
      return <OpenPageOption page={entry.page} />;
    case "file":
    case "folder":
      return (
        <>
          <Icon name={entry.icon} size={14} />
          <span className="mention-picker-label">{entry.label}</span>
          <span className="mention-picker-kind mention-picker-where">{entry.where}</span>
        </>
      );
    default:
      return (
        <>
          <Icon name={MENTION_KINDS[entry.kind].icon} size={14} />
          <span className="mention-picker-label">{entry.label}</span>
          <span className="mention-picker-kind">{MENTION_KINDS[entry.kind].word}</span>
        </>
      );
  }
}

/**
 * The Open page as the picker offers it: its words, and its record's chip, which is only shown here,
 * as picking the option mustn't follow the chip's link.
 */
function OpenPageOption({ page }: { readonly page: OpenPage }): ReactNode {
  return (
    <>
      <Icon name="app-window" size={14} />
      <span className="mention-picker-label">{OPEN_PAGE_MENTION}</span>
      <span className="mention-picker-open-page" inert>
        <OpenPageChip page={page} />
      </span>
    </>
  );
}
