import type { InfiniteData, UseInfiniteQueryResult, UseQueryResult } from "@tanstack/react-query";
import type {
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  FilesSpaceSearchResults,
} from "@the-office/contracts";
import { Alert, Button, Icon } from "@the-office/ui";
import type { KeyboardEvent, ReactNode } from "react";
import {
  ENTRY_KIND_ICONS,
  entryKindShown,
  entrySizeWords,
  modifiedWords,
} from "../files-spaces/files-space-words.ts";
import { RefusalAlert } from "../refusal-alert.tsx";
import {
  cantBeRead,
  EMPTY_FOLDER,
  FIND_UNREADABLE,
  findingWords,
  listingLabel,
  matchesLabel,
  noMatchWords,
  pickerFolderPathWords,
  pickLabel,
  readingFolder,
  SHOW_MORE,
  TRY_AGAIN,
  TRYING_AGAIN,
  unreachableTitle,
} from "./files-space-picker-words.ts";

/** How the rows are picked: by a box each (Attach), or not at all, files dimmed (choosing a folder). */
export type RowPicking =
  | { readonly kind: "folder" }
  | {
      readonly kind: "entries";
      readonly isPicked: (entry: FilesSpaceEntry) => boolean;
      /** Why an entry can't be picked now, such as the attach limit, or undefined. */
      readonly refusal: (entry: FilesSpaceEntry) => string | undefined;
      readonly onPick: (entry: FilesSpaceEntry) => void;
    };

export interface FolderRowsProps {
  readonly filesSpace: FilesSpace | undefined;
  readonly folderName: string;
  readonly folder: UseInfiniteQueryResult<InfiniteData<FilesSpaceFolderPage>>;
  readonly trying: { readonly isPending: boolean; mutate(): void };
  /** Find by name's matches while a name is typed, in place of the folder. */
  readonly find:
    { readonly name: string; readonly hits: UseQueryResult<FilesSpaceSearchResults> } | undefined;
  readonly picking: RowPicking;
  readonly onOpen: (folder: FilesSpaceEntry) => void;
  readonly onOpenParent: () => void;
}

/**
 * The folder's rows, or Find by name's matches (spec screens/files-space-picker.md, "Folder"):
 * folders first; a press on a folder's name or Enter on its row opens it; Backspace opens the parent.
 */
export function FolderRows(props: FolderRowsProps): ReactNode {
  const { filesSpace, trying, find, onOpenParent } = props;
  if (filesSpace === undefined) return null;
  if (filesSpace.unreachable !== null) {
    return (
      <div className="files-space-picker-state">
        <Alert
          tone="danger"
          title={unreachableTitle(filesSpace.name)}
          action={
            <Button
              size="sm"
              variant="secondary"
              loading={trying.isPending}
              onClick={() => trying.mutate()}
            >
              {trying.isPending ? TRYING_AGAIN : TRY_AGAIN}
            </Button>
          }
        >
          {filesSpace.unreachable.error}
        </Alert>
      </div>
    );
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== "Backspace" || event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    onOpenParent();
  };
  return (
    // Backspace anywhere in the listing opens the parent, as the spec's keys say.
    <div className="files-space-picker-rows" onKeyDown={onKeyDown}>
      {find === undefined ? (
        <Listing {...props} />
      ) : (
        <Matches {...props} filesSpaceName={filesSpace.name} find={find} />
      )}
    </div>
  );
}

function Listing({ folderName, folder, picking, onOpen }: FolderRowsProps): ReactNode {
  if (folder.error) {
    return (
      <div className="files-space-picker-state">
        <RefusalAlert
          title={cantBeRead(folderName)}
          error={folder.error}
          action={
            <Button size="sm" variant="secondary" onClick={() => void folder.refetch()}>
              {TRY_AGAIN}
            </Button>
          }
        />
      </div>
    );
  }
  if (folder.data === undefined) {
    return <Quiet words={readingFolder(folderName)} />;
  }
  const entries = foldersFirst(folder.data.pages.flatMap(({ entries: page }) => page));
  return (
    <>
      {entries.length === 0 ? (
        <Quiet words={EMPTY_FOLDER} />
      ) : (
        <ul aria-label={listingLabel(folderName)}>
          {entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} picking={picking} onOpen={onOpen} />
          ))}
        </ul>
      )}
      {folder.hasNextPage && (
        <div className="files-space-picker-more">
          <Button
            size="sm"
            variant="ghost"
            loading={folder.isFetchingNextPage}
            onClick={() => void folder.fetchNextPage()}
          >
            {SHOW_MORE}
          </Button>
        </div>
      )}
    </>
  );
}

function Matches({
  filesSpaceName,
  find,
  picking,
  onOpen,
}: FolderRowsProps & {
  readonly filesSpaceName: string;
  readonly find: NonNullable<FolderRowsProps["find"]>;
}): ReactNode {
  const { name, hits } = find;
  if (hits.error) return <RefusalAlert title={FIND_UNREADABLE} error={hits.error} />;
  if (hits.data === undefined) return <Quiet words={findingWords(name)} />;
  if (hits.data.length === 0) return <Quiet words={noMatchWords(filesSpaceName, name)} />;
  return (
    <ul aria-label={matchesLabel(name)}>
      {hits.data.map(({ entry, filesSpaceName: hitSpaceName }) => (
        <EntryRow
          key={entry.id}
          entry={entry}
          under={pickerFolderPathWords(hitSpaceName, parentPathOf(entry.path))}
          picking={picking}
          onOpen={onOpen}
        />
      ))}
    </ul>
  );
}

function EntryRow({
  entry,
  under,
  picking,
  onOpen,
}: {
  readonly entry: FilesSpaceEntry;
  /** The folder's path under the name, for a match. */
  readonly under?: string;
  readonly picking: RowPicking;
  readonly onOpen: (folder: FilesSpaceEntry) => void;
}): ReactNode {
  const isFolder = entry.kind === "folder";
  const dim = !isFolder && picking.kind === "folder";
  const onKeyDown = (event: KeyboardEvent<HTMLLIElement>): void => {
    if (event.key !== "Enter" || !isFolder) return;
    event.preventDefault();
    onOpen(entry);
  };
  return (
    <li
      className={`files-space-picker-row${dim ? " dim" : ""}${picking.kind === "entries" ? " picking" : ""}`}
      onKeyDown={onKeyDown}
    >
      {picking.kind === "entries" && <PickBox entry={entry} picking={picking} />}
      <Icon name={ENTRY_KIND_ICONS[entryKindShown(entry)]} size={16} />
      <span className="files-space-picker-name-words">
        {isFolder ? (
          <button type="button" className="files-space-picker-open" onClick={() => onOpen(entry)}>
            {entry.name}
          </button>
        ) : (
          <span className="files-space-picker-name" aria-disabled={dim ? "true" : undefined}>
            {entry.name}
          </span>
        )}
        {under !== undefined && <span className="files-space-picker-under">{under}</span>}
      </span>
      <span className="files-space-picker-number">{entrySizeWords(entry)}</span>
      <span className="files-space-picker-number">{modifiedWords(entry.modifiedAt)}</span>
    </li>
  );
}

/** A row's box: Space or a press picks it, or leaves it out again; Enter doesn't. */
function PickBox({
  entry,
  picking,
}: {
  readonly entry: FilesSpaceEntry;
  readonly picking: Extract<RowPicking, { kind: "entries" }>;
}): ReactNode {
  const picked = picking.isPicked(entry);
  const refusal = picked ? undefined : picking.refusal(entry);
  return (
    <button
      type="button"
      role="checkbox"
      className={`files-space-picker-box${picked ? " on" : ""}`}
      aria-checked={picked}
      aria-label={pickLabel(entry.name)}
      disabled={refusal !== undefined}
      title={refusal}
      // A box picks on Space alone: Enter is the row's, opening a folder and doing nothing on a file.
      onKeyDown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}
      onClick={() => picking.onPick(entry)}
    >
      {picked && <Icon name="check" size={12} strokeWidth={3} />}
    </button>
  );
}

function Quiet({ words }: { readonly words: string }): ReactNode {
  return <p className="files-space-picker-state files-space-picker-quiet">{words}</p>;
}

/** Folders first, each part in the order the service sorted it, by name. */
function foldersFirst(entries: readonly FilesSpaceEntry[]): FilesSpaceEntry[] {
  return [
    ...entries.filter(({ kind }) => kind === "folder"),
    ...entries.filter(({ kind }) => kind === "file"),
  ];
}

/** The folder a path is in, "" for the root. */
function parentPathOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}
