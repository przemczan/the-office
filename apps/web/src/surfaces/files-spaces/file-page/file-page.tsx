import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, Navigate, useParams } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceEntry, FilesSpaceEntryPage } from "@the-office/contracts";
import {
  Badge,
  Button,
  Card,
  DescriptionList,
  Icon,
  IconButton,
  Menu,
  PlainMark,
  TextButton,
  type MenuItem,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ApiError } from "../../../api/api-client.ts";
import { fileContentUrl, filesSpaceQueries } from "../../../api/files.ts";
import { rowsOf } from "../../../api/pages.ts";
import { PlainTextFile } from "../../../shell/attachments/plain-text-file.tsx";
import { useCopyText } from "../../../shell/copy-text.ts";
import { sizeWords } from "../../../shell/files-spaces/files-space-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useLiesInToolFolder } from "../../../shell/shelf-tools/use-lies-in-tool-folder.ts";
import { useEntryActions } from "../entry-actions.tsx";
import { EntryElsewhere, FilesSpaceLoading, NotFound, Unreadable } from "../files-space-states.tsx";
import {
  ALL_OF_ITS_HISTORY,
  COPY,
  COPY_LINK,
  COPY_TO,
  copyPathLabel,
  DELETE,
  DETAILS,
  DETAILS_FILES_SPACE,
  DETAILS_KIND,
  DETAILS_MODIFIED,
  DETAILS_PATH,
  DETAILS_PROJECT_SPACE,
  DETAILS_SIZE,
  DOWNLOAD,
  ENTRY_KIND_ICONS,
  ENTRY_KIND_WORDS,
  entryKindShown,
  FILE_ACTIONS,
  fileLine,
  firstLinesLabel,
  fullTimeWords,
  HISTORY_CARD,
  HTML_AS_TEXT_WORDS,
  HTML_PREVIEW_WORDS,
  LINK_PLACE_AS,
  LINK_PLACE_ICONS,
  LINKED_FROM,
  LINKED_FROM_EMPTY,
  linkedFromHead,
  linkedMarkLabel,
  linkedByWords,
  linkPlaceTitle,
  modifiedWords,
  MORE,
  MOVE_TO,
  NO_PREVIEW,
  nameRuleWarning,
  OPEN,
  OPEN_TO_READ_ALL,
  openPictureLabel,
  PAGE_CANT_BE_READ,
  PATH_COPIED,
  PATH_CRUMB,
  PATH_NOT_COPIED,
  PREVIEW,
  PREVIEW_LINES,
  projectSpaceMarkWords,
  RENAME,
  RENAME_FIRST,
  unreachableActionWords,
  writesDisabledWords,
  type EntryKindShown,
} from "../files-spaces-words.ts";
import { foldHistory, linesOf } from "../history/fold-history.ts";
import { HistoryLineShown } from "../history/history-line.tsx";
import { useOpenFilesSpace } from "../open-files-space.tsx";
import { RecordLink } from "../record-link.tsx";
import { FileWindow, windowKindOf } from "./file-windows.tsx";
import { firstLinesOf, fileTextQuery, PREVIEW_READ_BYTES } from "./file-text.ts";
import { VersionsCard } from "./versions-card.tsx";
import "./file-page.css";

/** How many of its newest History entries a file's page shows. */
export const FILE_HISTORY_SHOWN = 5;

/**
 * A file's page, in place of the listing (spec screens/files-spaces.md, "A file's page"): its head
 * and actions, then Preview, Details, Linked from, Versions and History. A folder's id opens the
 * folder; a file in the bin or gone shows its state.
 */
export function FilePage(): ReactNode {
  const filesSpace = useOpenFilesSpace();
  const { fileId } = useParams({ strict: false });
  if (fileId === undefined) return <NotFound what="file" />;
  return <FileRead key={fileId} filesSpace={filesSpace} fileId={fileId} />;
}

function FileRead({
  filesSpace,
  fileId,
}: {
  readonly filesSpace: FilesSpace;
  readonly fileId: string;
}): ReactNode {
  const page = useQuery(filesSpaceQueries.entry(filesSpace.id, fileId));
  if (page.isPending) return <FilesSpaceLoading />;
  if (page.error) {
    if (page.error instanceof ApiError && page.error.status === 404) {
      // Moved, to another Files space too, in the bin, or gone: read where it is by its id alone.
      return <EntryElsewhere what="file" entryId={fileId} />;
    }
    return <Unreadable error={page.error} onTryAgain={() => void page.refetch()} />;
  }
  if (page.data.entry.kind === "folder") {
    return (
      <Navigate
        to="/files-spaces/$filesSpaceId/folders/$folderId"
        params={{ filesSpaceId: filesSpace.id, folderId: page.data.entry.id }}
        replace
      />
    );
  }
  return (
    <FileShown filesSpace={filesSpace} page={page.data} onReadAgain={() => void page.refetch()} />
  );
}

function FileShown({
  filesSpace,
  page,
  onReadAgain,
}: {
  readonly filesSpace: FilesSpace;
  readonly page: FilesSpaceEntryPage;
  readonly onReadAgain: () => void;
}): ReactNode {
  const { entry, ancestors, versions } = page;
  const kind = entryKindShown(entry);
  const windowKind = windowKindOf(kind);
  const [opened, setOpened] = useState(false);
  const linked = useQuery(filesSpaceQueries.linkedFrom(filesSpace.id, entry.id));
  const projectSpace = projectSpaceOf(filesSpace, [...ancestors, entry]);
  const open = (): void => setOpened(true);
  return (
    <div className="files-file-page">
      <FileCrumb filesSpace={filesSpace} entry={entry} ancestors={ancestors} />
      <header className="files-file-head">
        <span className="files-file-icon" aria-hidden="true">
          <Icon name={ENTRY_KIND_ICONS[kind]} size={22} />
        </span>
        <div className="files-file-title">
          <h2>{entry.name}</h2>
          <p className="files-file-meta">
            {fileLine(
              ENTRY_KIND_WORDS[kind],
              sizeWords(entry.size),
              modifiedWords(entry.modifiedAt),
            )}
            {projectSpace !== undefined && (
              <PlainMark words={projectSpaceMarkWords(projectSpace.projectName)}>
                <Icon name="folder-kanban" size={14} />
              </PlainMark>
            )}
            {(linked.data?.total ?? 0) > 0 && (
              <PlainMark words={linkedMarkLabel(linked.data?.total ?? 0)}>
                <Icon name="link" size={14} />
                {linked.data?.total}
              </PlainMark>
            )}
            {entry.nameProblems.length > 0 && (
              <PlainMark words={nameRuleWarning(entry.nameProblems)} className="files-file-warning">
                <Icon name="triangle-alert" size={14} />
              </PlainMark>
            )}
          </p>
        </div>
        <FileActions
          filesSpace={filesSpace}
          entry={entry}
          onOpen={windowKind === undefined ? undefined : open}
        />
      </header>
      <div className="files-file-cards">
        <div className="files-file-main">
          <section aria-label={PREVIEW} className="files-file-card">
            <Card title={PREVIEW}>
              <FilePreview entry={entry} kind={kind} onOpen={open} />
            </Card>
          </section>
        </div>
        <div className="files-file-side">
          <FileDetails
            filesSpace={filesSpace}
            entry={entry}
            kind={kind}
            projectName={projectSpace?.projectName}
          />
          <section aria-label={LINKED_FROM} className="files-file-card">
            <Card title={linkedFromHead(linked.data?.total ?? 0)} padding="none">
              {linked.error && <RefusalAlert title={PAGE_CANT_BE_READ} error={linked.error} />}
              {linked.data &&
                (linked.data.places.length === 0 ? (
                  <p className="files-file-card-empty">{LINKED_FROM_EMPTY}</p>
                ) : (
                  <ul className="files-file-rows">
                    {linked.data.places.map((place) => (
                      <li key={`${place.kind}:${place.id}:${place.as}`} className="files-linked">
                        <Icon name={LINK_PLACE_ICONS[place.kind]} size={16} />
                        <div className="files-linked-text">
                          <RecordLink kind={place.kind} id={place.id}>
                            {linkPlaceTitle(place)}
                          </RecordLink>
                          <span>{linkedByWords(place.by, place.at)}</span>
                        </div>
                        <Badge size="sm">{LINK_PLACE_AS[place.as]}</Badge>
                      </li>
                    ))}
                  </ul>
                ))}
            </Card>
          </section>
          <VersionsCard
            filesSpace={filesSpace}
            entry={entry}
            versions={versions}
            onReadAgain={onReadAgain}
          />
          <FileHistory filesSpace={filesSpace} entry={entry} />
        </div>
      </div>
      {opened && windowKind !== undefined && (
        <FileWindow kind={windowKind} entry={entry} onClose={() => setOpened(false)} />
      )}
    </div>
  );
}

/** The folder path down to the file, each folder a link, the file's name last. */
function FileCrumb({
  filesSpace,
  entry,
  ancestors,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
  readonly ancestors: readonly FilesSpaceEntry[];
}): ReactNode {
  const folders = ancestors.filter((folder) => folder.path !== "");
  return (
    <nav className="files-file-crumb" aria-label={PATH_CRUMB}>
      <ol>
        <li>
          <Link to="/files-spaces/$filesSpaceId" params={{ filesSpaceId: filesSpace.id }}>
            {filesSpace.name}
          </Link>
        </li>
        {folders.map((folder) => (
          <li key={folder.id}>
            <Link
              to="/files-spaces/$filesSpaceId/folders/$folderId"
              params={{ filesSpaceId: filesSpace.id, folderId: folder.id }}
            >
              {folder.name}
            </Link>
          </li>
        ))}
        <li aria-current="page">{entry.name}</li>
      </ol>
    </nav>
  );
}

/** A More menu's action, disabled with its reason as its tooltip when there is one. */
function menuItem(
  label: string,
  icon: string,
  why: string | undefined,
  onSelect: () => void,
  danger = false,
): MenuItem {
  return {
    label: why === undefined ? label : <span title={why}>{label}</span>,
    icon: <Icon name={icon} size={14} />,
    disabled: why !== undefined,
    danger,
    onSelect,
  };
}

/**
 * Open (primary) for a kind that opens in the app, Download (primary for one that only downloads),
 * and More: Rename, Move to…, Copy to…, Copy link and Delete, each write disabled with its reason
 * while the Files space is unreachable or being copied.
 */
function FileActions({
  filesSpace,
  entry,
  onOpen,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
  readonly onOpen: (() => void) | undefined;
}): ReactNode {
  const { actions, windows } = useEntryActions(filesSpace);
  const download = fileContentUrl(filesSpace.id, entry.id, { download: true });
  const writesWhy = writesDisabledWords(filesSpace);
  const renameFirst = entry.nameProblems.length > 0 ? RENAME_FIRST : undefined;
  // A copy reads this Files space and writes elsewhere, so only an unreachable one holds it.
  const copyWhy =
    (filesSpace.unreachable !== null ? unreachableActionWords(filesSpace.name) : undefined) ??
    renameFirst;
  return (
    <div className="files-file-actions" role="group" aria-label={FILE_ACTIONS}>
      {onOpen !== undefined && (
        <Button
          variant="primary"
          iconLeft={<Icon name="external-link" size={15} />}
          onClick={onOpen}
        >
          {OPEN}
        </Button>
      )}
      {onOpen === undefined ? (
        <Button
          variant="primary"
          iconLeft={<Icon name="download" size={15} />}
          onClick={() => window.location.assign(download)}
        >
          {DOWNLOAD}
        </Button>
      ) : (
        <a className="link-button" href={download} download={entry.name}>
          <Icon name="download" size={15} />
          {DOWNLOAD}
        </a>
      )}
      <Menu
        align="end"
        title={MORE}
        trigger={
          <IconButton variant="secondary" label={MORE} icon={<Icon name="ellipsis" size={16} />} />
        }
        items={[
          menuItem(RENAME, "pencil", writesWhy, () => actions.rename(entry)),
          menuItem(MOVE_TO, "folder-input", writesWhy ?? renameFirst, () =>
            actions.moveTo([entry]),
          ),
          menuItem(COPY_TO, "copy", copyWhy, () => actions.copyTo([entry])),
          menuItem(COPY_LINK, "link", undefined, () => actions.copyLink(entry)),
          { divider: true },
          menuItem(DELETE, "trash-2", writesWhy, () => actions.delete([entry]), true),
        ]}
      />
      {windows}
    </div>
  );
}

function FilePreview({
  entry,
  kind,
  onOpen,
}: {
  readonly entry: FilesSpaceEntry;
  readonly kind: EntryKindShown;
  readonly onOpen: () => void;
}): ReactNode {
  switch (kind) {
    case "picture":
      return (
        <button
          type="button"
          className="files-preview-picture"
          aria-label={openPictureLabel(entry.name)}
          onClick={onOpen}
        >
          <img src={fileContentUrl(entry.filesSpaceId, entry.id)} alt="" />
        </button>
      );
    case "text":
      return <TextPreview entry={entry} onOpen={onOpen} />;
    case "html":
      return <HtmlPreview entry={entry} onOpen={onOpen} />;
    default:
      return <p className="files-preview-none">{NO_PREVIEW}</p>;
  }
}

function HtmlPreview({
  entry,
  onOpen,
}: {
  readonly entry: FilesSpaceEntry;
  readonly onOpen: () => void;
}): ReactNode {
  const liesInToolFolder = useLiesInToolFolder(entry);
  return (
    <div className="files-preview-html">
      {liesInToolFolder !== undefined && (
        <p>{liesInToolFolder ? HTML_AS_TEXT_WORDS : HTML_PREVIEW_WORDS}</p>
      )}
      <Button
        variant="secondary"
        iconLeft={<Icon name="external-link" size={14} />}
        onClick={onOpen}
      >
        {OPEN}
      </Button>
    </div>
  );
}

function TextPreview({
  entry,
  onOpen,
}: {
  readonly entry: FilesSpaceEntry;
  readonly onOpen: () => void;
}): ReactNode {
  const text = useQuery(fileTextQuery(entry, PREVIEW_READ_BYTES));
  if (text.isPending) return <FilesSpaceLoading name={entry.name} />;
  if (text.error) return <RefusalAlert title={PAGE_CANT_BE_READ} error={text.error} />;
  return (
    <div className="files-preview-text">
      <div role="region" aria-label={firstLinesLabel(PREVIEW_LINES)} tabIndex={0}>
        <PlainTextFile text={firstLinesOf(text.data, PREVIEW_LINES)} />
      </div>
      <TextButton onClick={onOpen}>
        {OPEN_TO_READ_ALL}
        <Icon name="arrow-right" size={14} />
      </TextButton>
    </div>
  );
}

function FileDetails({
  filesSpace,
  entry,
  kind,
  projectName,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
  readonly kind: EntryKindShown;
  readonly projectName: string | undefined;
}): ReactNode {
  const copyText = useCopyText();
  return (
    <section aria-label={DETAILS} className="files-file-card">
      <Card title={DETAILS}>
        <DescriptionList
          items={[
            { label: DETAILS_FILES_SPACE, value: filesSpace.name },
            {
              label: DETAILS_PATH,
              value: (
                <span className="files-details-path">
                  <code>{entry.path}</code>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={copyPathLabel(entry.path)}
                    iconLeft={<Icon name="copy" size={13} />}
                    onClick={() =>
                      copyText(entry.path, { copied: PATH_COPIED, notCopied: PATH_NOT_COPIED })
                    }
                  >
                    {COPY}
                  </Button>
                </span>
              ),
            },
            { label: DETAILS_KIND, value: ENTRY_KIND_WORDS[kind] },
            { label: DETAILS_SIZE, value: sizeWords(entry.size) },
            {
              label: DETAILS_MODIFIED,
              value:
                entry.modifiedAt === null ? modifiedWords(null) : fullTimeWords(entry.modifiedAt),
            },
            ...(projectName === undefined
              ? []
              : [{ label: DETAILS_PROJECT_SPACE, value: projectName }]),
          ]}
        />
      </Card>
    </section>
  );
}

/** The file's newest History lines, and the way to all of it on the History tab. */
function FileHistory({
  filesSpace,
  entry,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
}): ReactNode {
  const history = useInfiniteQuery(filesSpaceQueries.history(filesSpace.id, { entryId: entry.id }));
  const lines = linesOf(foldHistory(rowsOf(history.data))).slice(0, FILE_HISTORY_SHOWN);
  return (
    <section aria-label={HISTORY_CARD} className="files-file-card">
      <Card title={HISTORY_CARD} padding="none">
        {history.error && <RefusalAlert title={PAGE_CANT_BE_READ} error={history.error} />}
        {lines.length > 0 && (
          <ul className="files-history-list">
            {lines.map((line) => (
              <HistoryLineShown
                key={line.key}
                filesSpace={filesSpace}
                line={line}
                time={momentWords(line.first.at)}
              />
            ))}
          </ul>
        )}
        <p className="files-file-card-foot">
          <Link
            to="/files-spaces/$filesSpaceId/history"
            params={{ filesSpaceId: filesSpace.id }}
            search={{ file: entry.id }}
          >
            {ALL_OF_ITS_HISTORY}
            <Icon name="arrow-right" size={13} />
          </Link>
        </p>
      </Card>
    </section>
  );
}

/** The Project space the file is inside, the nearest when one is inside another. */
function projectSpaceOf(
  filesSpace: FilesSpace,
  path: readonly FilesSpaceEntry[],
): FilesSpace["projectSpaces"][number] | undefined {
  for (const folder of path.toReversed()) {
    const found = filesSpace.projectSpaces.find(({ folderId }) => folderId === folder.id);
    if (found !== undefined) return found;
  }
  return undefined;
}
