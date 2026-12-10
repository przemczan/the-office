import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceHistoryEntry } from "@the-office/contracts";
import { Button, EmptyState, Icon, IconButton } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries, type FilesSpaceNarrowing } from "../../../api/files.ts";
import { rowsOf } from "../../../api/pages.ts";
import { clockOf, dayLineWords } from "../../../shell/time.ts";
import { FilesSpaceLoading, Unreadable } from "../files-space-states.tsx";
import { historySearchOf, type HistorySearch } from "../files-spaces-search.ts";
import {
  folderPathWords,
  HISTORY_LIST,
  historyEmptyWords,
  nameOfPath,
  NARROWED_TO,
  narrowedToFile,
  narrowedToFolder,
  READING,
  SHOW_OLDER,
  SHOW_WHOLE_FILES_SPACE,
  THIS_FILE,
  THIS_FOLDER,
} from "../files-spaces-words.ts";
import { useOpenFilesSpace } from "../open-files-space.tsx";
import { foldHistory } from "./fold-history.ts";
import { HistoryLineShown } from "./history-line.tsx";

/**
 * The History tab (spec screens/files-spaces.md, "History tab"): the Files space's changes, newest
 * first under a heading per day, several files of one change folded, 50 a page with Show older;
 * narrowed by the address to a folder and all below it, or to one file, with a chip that clears it.
 * It shows while the Files space is unreachable, as it reads The Office's own records.
 */
export function HistoryTab(): ReactNode {
  const filesSpace = useOpenFilesSpace();
  const search = historySearchOf(useSearch({ strict: false }));
  return <HistoryShown key={narrowingKeyOf(search)} filesSpace={filesSpace} search={search} />;
}

function narrowingKeyOf(search: HistorySearch): string {
  return search.file ?? search.folder ?? "";
}

function narrowingOf(search: HistorySearch): FilesSpaceNarrowing {
  if (search.file !== undefined) return { entryId: search.file };
  if (search.folder !== undefined) return { folderId: search.folder };
  return {};
}

function HistoryShown({
  filesSpace,
  search,
}: {
  readonly filesSpace: FilesSpace;
  readonly search: HistorySearch;
}): ReactNode {
  const history = useInfiniteQuery(filesSpaceQueries.history(filesSpace.id, narrowingOf(search)));
  const narrowedId = search.file ?? search.folder;
  const narrowed = useQuery({
    ...filesSpaceQueries.entry(filesSpace.id, narrowedId ?? ""),
    enabled: narrowedId !== undefined,
  });
  const rows = rowsOf(history.data);
  // One in the bin or gone has no page to read: its path comes from its History, if any shows it.
  const narrowedPath = narrowed.isError
    ? history.isPending
      ? undefined
      : (lastPathOf(rows, narrowedId ?? "") ?? null)
    : narrowed.data?.entry.path;
  const narrowedName =
    narrowedPath === undefined
      ? undefined
      : search.file !== undefined
        ? narrowedPath === null
          ? THIS_FILE
          : nameOfPath(narrowedPath)
        : narrowedPath === null
          ? THIS_FOLDER
          : folderPathWords(narrowedPath, filesSpace.name);
  const narrowedWords =
    narrowedName === undefined
      ? undefined
      : search.file !== undefined
        ? narrowedToFile(narrowedName)
        : narrowedToFolder(narrowedName);
  const days = foldHistory(rows);
  return (
    <div className="files-history">
      {narrowedId !== undefined && (
        <NarrowingChip
          filesSpace={filesSpace}
          icon={search.file !== undefined ? "file-text" : "folder"}
          words={narrowedWords}
        />
      )}
      {history.isPending && <FilesSpaceLoading />}
      {history.error && (
        <Unreadable error={history.error} onTryAgain={() => void history.refetch()} />
      )}
      {history.data && days.length === 0 && (
        <EmptyState icon="history" title={historyEmptyWords(narrowedName)} />
      )}
      {days.length > 0 && (
        <div className="files-history-days" aria-label={HISTORY_LIST} role="region">
          {days.map((day) => (
            <section key={day.lines[0]?.key ?? day.at} className="files-history-day">
              <h3>{dayLineWords(day.at)}</h3>
              <ul className="files-history-list">
                {day.lines.map((line) => (
                  <HistoryLineShown
                    key={line.key}
                    filesSpace={filesSpace}
                    line={line}
                    time={clockOf(line.first.at)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {history.hasNextPage && (
        <div className="files-history-more">
          <Button
            variant="secondary"
            loading={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            {SHOW_OLDER}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Where an entry's newest change left it: a move's or rename's target, any other change's path. */
function lastPathOf(rows: readonly FilesSpaceHistoryEntry[], entryId: string): string | undefined {
  const newest = rows.find((row) => row.entryId === entryId);
  if (newest === undefined) return undefined;
  const moved = newest.change === "move" || newest.change === "rename";
  return (moved ? newest.toPath : null) ?? newest.path ?? undefined;
}

/** "In <folder path> and below" or "Only <file>", with × back to the whole Files space. */
function NarrowingChip({
  filesSpace,
  icon,
  words,
}: {
  readonly filesSpace: FilesSpace;
  readonly icon: string;
  readonly words: string | undefined;
}): ReactNode {
  const navigate = useNavigate();
  return (
    <div className="files-history-chip" role="group" aria-label={NARROWED_TO}>
      <Icon name={icon} size={14} />
      <span>{words ?? READING}</span>
      <IconButton
        size="xs"
        label={SHOW_WHOLE_FILES_SPACE}
        icon={<Icon name="x" size={13} />}
        onClick={() =>
          void navigate({
            to: "/files-spaces/$filesSpaceId/history",
            params: { filesSpaceId: filesSpace.id },
            search: {},
          })
        }
      />
    </div>
  );
}
