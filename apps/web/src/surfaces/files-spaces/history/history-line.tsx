import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceHistoryEntry } from "@the-office/contracts";
import { Icon, TextButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { filesSpaceQueries } from "../../../api/files.ts";
import {
  ANOTHER_FILES_SPACE,
  CHANGE_ICONS,
  CHANGE_SOURCE_WORD,
  CHANGE_TARGET_WORD,
  CHANGE_VERBS,
  FOR_RECORD_WORD,
  foldedFilesWords,
  HIDE_THE_FILES,
  nameOfPath,
  parentNameOf,
  parentPathOf,
  showFilesWords,
  STORAGE_KIND_WORDS,
} from "../files-spaces-words.ts";
import { RecordLink } from "../record-link.tsx";
import type { HistoryLine } from "./fold-history.ts";
import "./history.css";

/**
 * One line of a Files space's History: the change's icon, who made it, what, each file and folder a
 * link, the work it was made for, and the time; a folded line opens to its files.
 */
export function HistoryLineShown({
  filesSpace,
  line,
  time,
}: {
  readonly filesSpace: Pick<FilesSpace, "id" | "name">;
  readonly line: HistoryLine;
  /** The time as the list shows it: the clock under a day's heading. */
  readonly time: string;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const { first, entries, change } = line;
  const folded = entries.length > 1;
  return (
    <li className="files-history-line">
      <span className="files-history-icon" aria-hidden="true">
        <Icon name={CHANGE_ICONS[change]} size={14} />
      </span>
      <div className="files-history-text">
        <p>
          <strong>{first.by}</strong> {CHANGE_VERBS[change]}
          {folded ? (
            <> {foldedFilesWords(entries.length)}</>
          ) : (
            first.path !== null &&
            first.path !== "" && (
              <>
                {" "}
                <EntryLink filesSpace={filesSpace} entry={first} />
              </>
            )
          )}
          <Target filesSpace={filesSpace} entry={first} />
          {first.askedBy !== null && (
            <>
              {" "}
              {FOR_RECORD_WORD}{" "}
              <RecordLink kind={first.askedBy.kind} id={first.askedBy.id}>
                {first.askedBy.title}
              </RecordLink>
            </>
          )}
        </p>
        {folded && (
          <>
            <TextButton aria-expanded={open} onClick={() => setOpen(!open)}>
              <Icon name={open ? "chevron-down" : "chevron-right"} size={13} />
              {open ? HIDE_THE_FILES : showFilesWords(entries.length)}
            </TextButton>
            {open && (
              <ul className="files-history-fold">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <EntryLink filesSpace={filesSpace} entry={entry} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <time className="files-history-time" dateTime={first.at}>
        {time}
      </time>
    </li>
  );
}

/** A folder a change names: its words, and where it opens when the History knows its id. */
interface FolderNamed {
  readonly words: string;
  readonly filesSpaceId: string;
  readonly folderId: string | null;
  readonly root: boolean;
}

/**
 * Where a change came from and went, each folder a link when the History knows it: a move's or
 * copy's folders, an upload's folder, a rename's new name, a storage change's new storage. An entry
 * recorded before its folders were names them alone.
 */
function Target({
  filesSpace,
  entry,
}: {
  readonly filesSpace: Pick<FilesSpace, "id" | "name">;
  readonly entry: FilesSpaceHistoryEntry;
}): ReactNode {
  const elsewhere =
    entry.toFilesSpaceId !== null && entry.toFilesSpaceId !== filesSpace.id
      ? entry.toFilesSpaceId
      : undefined;
  const list = useQuery({ ...filesSpaceQueries.list(), enabled: elsewhere !== undefined });
  const targetFilesSpace =
    elsewhere === undefined
      ? filesSpace
      : {
          id: elsewhere,
          name: list.data?.find(({ id }) => id === elsewhere)?.name ?? ANOTHER_FILES_SPACE,
        };
  const moved = entry.change === "move" || entry.change === "copy";
  const source =
    moved && entry.path !== null ? folderOf(entry.path, entry.folderId, filesSpace) : undefined;
  const target = targetOf(entry, filesSpace, targetFilesSpace);
  return (
    <>
      {source !== undefined && (
        <>
          {" "}
          {CHANGE_SOURCE_WORD} <FolderLink folder={source} />
        </>
      )}
      {target !== undefined && (
        <>
          {" "}
          {CHANGE_TARGET_WORD}{" "}
          {typeof target === "string" ? target : <FolderLink folder={target} />}
        </>
      )}
    </>
  );
}

function targetOf(
  entry: FilesSpaceHistoryEntry,
  filesSpace: Pick<FilesSpace, "id" | "name">,
  targetFilesSpace: Pick<FilesSpace, "id" | "name">,
): FolderNamed | string | undefined {
  switch (entry.change) {
    case "move":
    case "copy":
      return entry.toPath === null
        ? undefined
        : folderOf(entry.toPath, entry.toFolderId, targetFilesSpace);
    case "rename":
      return entry.toPath === null ? undefined : nameOfPath(entry.toPath);
    case "upload":
      return entry.path === null ? undefined : folderOf(entry.path, entry.folderId, filesSpace);
    case "storage-changed":
      return entry.toStorageKind === null ? undefined : STORAGE_KIND_WORDS[entry.toStorageKind];
    default:
      return undefined;
  }
}

/** The folder a path is in, in a Files space; the Files space's name for its root. */
function folderOf(
  path: string,
  folderId: string | null,
  filesSpace: Pick<FilesSpace, "id" | "name">,
): FolderNamed {
  return {
    words: parentNameOf(path, filesSpace.name),
    filesSpaceId: filesSpace.id,
    folderId,
    root: parentPathOf(path) === "",
  };
}

/** A folder as a link to its listing, the root's to its Files space; its name alone when unknown. */
function FolderLink({ folder }: { readonly folder: FolderNamed }): ReactNode {
  if (folder.folderId === null) return <span>{folder.words}</span>;
  if (folder.root) {
    return (
      <Link to="/files-spaces/$filesSpaceId" params={{ filesSpaceId: folder.filesSpaceId }}>
        {folder.words}
      </Link>
    );
  }
  return (
    <Link
      to="/files-spaces/$filesSpaceId/folders/$folderId"
      params={{ filesSpaceId: folder.filesSpaceId, folderId: folder.folderId }}
    >
      {folder.words}
    </Link>
  );
}

/**
 * A change's file or folder by its name, a link to its page: a folder made opens as a folder, any
 * other opens the file's page, which sends a folder on to its listing. One deleted for good is gone.
 */
function EntryLink({
  filesSpace,
  entry,
}: {
  readonly filesSpace: Pick<FilesSpace, "id">;
  readonly entry: FilesSpaceHistoryEntry;
}): ReactNode {
  const name = nameOfPath(entry.path ?? "");
  if (entry.entryId === null || entry.change === "delete-for-good") return <span>{name}</span>;
  if (entry.change === "new-folder") {
    return (
      <Link
        to="/files-spaces/$filesSpaceId/folders/$folderId"
        params={{ filesSpaceId: filesSpace.id, folderId: entry.entryId }}
      >
        {name}
      </Link>
    );
  }
  return (
    <Link
      to="/files-spaces/$filesSpaceId/files/$fileId"
      params={{ filesSpaceId: filesSpace.id, fileId: entry.entryId }}
    >
      {name}
    </Link>
  );
}
