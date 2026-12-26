import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type {
  FilesSpace,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  Project,
} from "@the-office/contracts";
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  PlainMark,
  usePhone,
  type MenuItem,
} from "@the-office/ui";
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ApiError } from "../../api/api-client.ts";
import { filesSpaceQueries, ROOT_FOLDER } from "../../api/files.ts";
import { projectQueries } from "../../api/projects.ts";
import { useFilesSpaceProgress } from "../../shell/files-spaces/files-space-progress-context.ts";
import { FloatingMenu } from "../../shell/floating-menu.tsx";
import { ProjectMark } from "../../shell/project-mark.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import {
  carriesEntries,
  carriesFiles,
  draggedEntryIds,
  droppedFiles,
  ENTRY_DRAG_TYPE,
} from "./dropped-files.ts";
import {
  copyHeld,
  heldLabel,
  deleteHeld,
  moveHeld,
  useEntryActions,
  type EntryActions,
  type FolderTarget,
} from "./entry-actions.tsx";
import { FileWindow, windowKindOf, type FileWindowKind } from "./file-page/file-windows.tsx";
import { FindByNameField, useFindByName } from "./find-by-name.tsx";
import { EntryElsewhere, FilesSpaceLoading, NotFound, Unreadable } from "./files-space-states.tsx";
import {
  cantBeRead,
  CLEAR,
  COPY_LINK,
  COPY_TO,
  DELETE,
  DOWNLOAD,
  DOWNLOAD_AS_ZIP,
  droppedNotReadToast,
  dropToUpload,
  EMPTY_FOLDER,
  ENTRY_KIND_ICONS,
  entryKindShown,
  entrySizeWords,
  FIND_BY_NAME_NOTE,
  FIND_NOT_READ,
  findEmptyWords,
  foundWhere,
  FOLDED_PARTS,
  FOLDED_PARTS_LABEL,
  folderNameShown,
  fullTimeWords,
  HISTORY_TAB,
  LISTING_LABEL,
  MODIFIED_COLUMN,
  modifiedWords,
  MORE_ACTIONS,
  MOVE_TO,
  NAME_COLUMN,
  nameRuleWarning,
  OPEN,
  opensInTheApp,
  PATH_CRUMB,
  PROJECT_SPACE_OF,
  projectSpaceMarkWords,
  TOOL_SHELF_ICON,
  toolFolderMarkWords,
  TOOLS_FOLDER_MARK,
  readingFolder,
  RENAME,
  rowMoreLabel,
  SELECT_ALL,
  selectedWords,
  selectRowLabel,
  SELECTION_BAR,
  SIZE_COLUMN,
  sortLabel,
  TRY_AGAIN,
  WHERE_COLUMN,
  writesDisabledWords,
} from "./files-spaces-words.ts";
import { LinkedMark } from "./linked-mark.tsx";
import { useOpenFilesSpace } from "./open-files-space.tsx";
import { projectSpaceIn } from "./places.tsx";
import { useSelectMode } from "./select-mode.ts";
import {
  allToggled,
  keptListed,
  NO_SELECTION,
  pickedInOrder,
  rangeToggled,
  selectionState,
  toggled,
  type Selection,
  type SelectionState,
} from "./selection.ts";
import {
  keepSort,
  readSort,
  sortedEntries,
  sortPressed,
  type ListingSort,
  type SortColumn,
} from "./sort.ts";
import { useToolFolders, type ToolFolder } from "./tool-folders.ts";
import { useWindowedRows } from "./windowed-rows.ts";

// The Files tab of a folder (spec screens/files-spaces.md, "Folder bar", "Listing", "Selecting",
// "Dragging", "Search"): its path, then its folders and files, read a page at a time as they scroll
// into view; or, while Find by name holds words, the files and folders whose name matches.

/** A row's height before one is measured; the CSS sets it. */
const ROW_HEIGHT = 44;
/** How near the end of what is read the view comes before the next page is read. */
const READ_AHEAD_ROWS = 40;

export function FolderView(): ReactNode {
  const filesSpace = useOpenFilesSpace();
  const { folderId } = useParams({ strict: false });
  const address = folderId ?? ROOT_FOLDER;
  const folder = useInfiniteQuery(filesSpaceQueries.folder(filesSpace.id, address));
  const pages = folder.data?.pages ?? [];
  // Each page of rows read with its own count of the places linking them, so a long folder reads
  // as many counts as pages, never one a row.
  const linkedPlaces = useQueries({
    queries: pages.map((page) => ({
      ...filesSpaceQueries.linkedCounts(
        filesSpace.id,
        page.entries.map(({ id }) => id),
      ),
      enabled: page.entries.length > 0,
    })),
    combine: (counts) =>
      new Map(
        counts.flatMap(({ data }) =>
          (data?.entries ?? []).map(({ entryId, places }) => [entryId, places] as const),
        ),
      ),
  });
  if (folder.isPending) return <FilesSpaceLoading />;
  const [firstPage] = pages;
  if (firstPage === undefined) {
    if (folder.error === null) return <FilesSpaceLoading />;
    return folder.error instanceof ApiError && folder.error.status === 404 ? (
      folderId === undefined ? (
        <NotFound what="folder" />
      ) : (
        <EntryElsewhere what="folder" entryId={folderId} />
      )
    ) : (
      <Unreadable onTryAgain={() => void folder.refetch()} error={folder.error} />
    );
  }
  return (
    <FolderContents
      // Another folder starts with nothing picked.
      key={address}
      filesSpace={filesSpace}
      page={firstPage}
      entries={pages.flatMap((page) => page.entries)}
      reading={folder.isFetching}
      linkedPlaces={linkedPlaces}
      // A later page that failed waits for Try again, not for the next scroll.
      readMore={
        folder.hasNextPage && !folder.isFetchingNextPage && !folder.isFetchNextPageError
          ? () => void folder.fetchNextPage()
          : undefined
      }
      readError={
        folder.error === null
          ? undefined
          : {
              error: folder.error,
              tryAgain: () =>
                void (folder.isFetchNextPageError ? folder.fetchNextPage() : folder.refetch()),
            }
      }
    />
  );
}

const NO_LINKED_PLACES: ReadonlyMap<string, number> = new Map();

/** Where a drag would land, ringed, and the overlay's words while files from the computer come. */
interface DropTarget {
  /** The folder row or crumb part ringed; undefined for the folder shown. */
  readonly folderId?: string;
  readonly uploadingTo?: string;
}

export function FolderContents({
  filesSpace,
  page,
  entries,
  reading,
  linkedPlaces = NO_LINKED_PLACES,
  readMore,
  readError,
}: {
  readonly filesSpace: FilesSpace;
  readonly page: FilesSpaceFolderPage;
  readonly entries: readonly FilesSpaceEntry[];
  readonly reading: boolean;
  /** How many places link each entry, by its id, as read so far; none for one not read. */
  readonly linkedPlaces?: ReadonlyMap<string, number>;
  /** Reads the next page; undefined while there is none or it is being read. */
  readonly readMore?: () => void;
  /** A read that failed after the first page, shown under the rows. */
  readonly readError?: { readonly error: Error; readonly tryAgain: () => void };
}): ReactNode {
  const phone = usePhone();
  const selectMode = useSelectMode();
  const navigate = useNavigate();
  const progress = useFilesSpaceProgress();
  const showToast = useToast();
  const projects = useQuery(projectQueries.list());
  const toolFolders = useToolFolders(filesSpace.id);
  const shown = targetOf(page.folder, filesSpace);
  const [heldSelection, setSelection] = useState<Selection>(NO_SELECTION);
  const { actions, windows } = useEntryActions(filesSpace, {
    folderId: shown.folderId,
    // Undo brings them back unpicked.
    onGone: (gone) => setSelection((was) => unpicked(was, gone)),
  });
  const [sort, setSort] = useState<ListingSort>(() => readSort(localStorage));
  const find = useFindByName(filesSpace);
  // The matches stand in place of the listing, best match first.
  const found = find.finding ? (find.hits ?? []).map(({ entry }) => entry) : undefined;
  const rows = found ?? sortedEntries(entries, sort);
  // Only the shown Files space's rows are picked: another's are opened, downloaded or linked.
  const own = (entry: FilesSpaceEntry): boolean => entry.filesSpaceId === filesSpace.id;
  const order = rows.filter(own).map(({ id }) => id);
  const selection = keptListed(heldSelection, order);
  const picked = pickedInOrder(selection, rows);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  // A drag's own data can't be read until its drop, so the rows it carries are kept here.
  const draggedIds = useRef<ReadonlySet<string>>(new Set());
  const [fileOpen, setFileOpen] = useState<{
    readonly kind: FileWindowKind;
    readonly entry: FilesSpaceEntry;
  } | null>(null);
  const boxesShown = !phone || selectMode.on;
  const held = writesDisabledWords(filesSpace);

  // A phone's Done ends Select with nothing picked, so the selection bar goes with it.
  const [selectModeWas, setSelectModeWas] = useState(selectMode.on);
  if (selectModeWas !== selectMode.on) {
    setSelectModeWas(selectMode.on);
    if (phone && !selectMode.on) setSelection(NO_SELECTION);
  }

  useEffect(() => {
    if (selection.picked.size === 0) return;
    const clearOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Esc closes a window or a menu first.
      if (document.querySelector('[role="dialog"], [role="menu"]') !== null) return;
      setSelection(NO_SELECTION);
    };
    window.addEventListener("keydown", clearOnEscape);
    return () => window.removeEventListener("keydown", clearOnEscape);
  }, [selection.picked.size]);

  // Esc with nothing picked brings the folder back, as the field's own Esc does.
  const findClear = find.clear;
  useEffect(() => {
    if (!find.finding || selection.picked.size > 0) return;
    const clearOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="menu"]') !== null) return;
      findClear();
    };
    window.addEventListener("keydown", clearOnEscape);
    return () => window.removeEventListener("keydown", clearOnEscape);
  }, [find.finding, findClear, selection.picked.size]);

  const open = (entry: FilesSpaceEntry): void => {
    const params = { filesSpaceId: entry.filesSpaceId };
    if (entry.kind === "folder") {
      void navigate({
        to: "/files-spaces/$filesSpaceId/folders/$folderId",
        params: { ...params, folderId: entry.id },
      });
    } else {
      void navigate({
        to: "/files-spaces/$filesSpaceId/files/$fileId",
        params: { ...params, fileId: entry.id },
      });
    }
  };

  /** More › Open: a folder opens its listing; a file opens as its kind does. */
  const openFromMenu = (entry: FilesSpaceEntry): void => {
    const kind = windowKindOf(entryKindShown(entry));
    if (entry.kind === "file" && kind !== undefined) setFileOpen({ kind, entry });
    else open(entry);
  };

  const press = (entry: FilesSpaceEntry, event: MouseEvent): void => {
    if (!own(entry)) open(entry);
    else if (event.shiftKey) setSelection(rangeToggled(selection, order, entry.id));
    else if (event.ctrlKey || event.metaKey || (phone && selectMode.on)) {
      setSelection(toggled(selection, entry.id));
    } else open(entry);
  };

  const entriesById = new Map(rows.map((row) => [row.id, row]));
  const dragged = (dataTransfer: DataTransfer): FilesSpaceEntry[] =>
    draggedEntryIds(dataTransfer).flatMap((id) => entriesById.get(id) ?? []);

  // The drop's items are read before its event ends; a folder's files after.
  const uploadDropped = async (dataTransfer: DataTransfer, into: FolderTarget): Promise<void> => {
    const files = await droppedFiles(dataTransfer).catch((error: unknown) => {
      showToast(droppedNotReadToast(error instanceof Error ? error.message : String(error)));
      return [];
    });
    if (files.length === 0) return;
    progress.upload(files, {
      filesSpaceId: filesSpace.id,
      filesSpaceName: filesSpace.name,
      ...into,
    });
  };

  /** A folder row's or crumb part's drop: rows move into it, files from the computer upload. */
  const folderDrop = (folder: FilesSpaceEntry) => {
    const target = { ...targetOf(folder, filesSpace), path: folder.path };
    const takes = (dataTransfer: DataTransfer): boolean =>
      held === undefined &&
      (carriesFiles(dataTransfer) ||
        (carriesEntries(dataTransfer) && !draggedIds.current.has(folder.id)));
    return {
      onDragOver: (event: DragEvent): void => {
        const files = carriesFiles(event.dataTransfer);
        if (!takes(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = files ? "copy" : "move";
        if (drop?.folderId !== folder.id) {
          setDrop({ folderId: folder.id, ...(files && { uploadingTo: target.folderName }) });
        }
      },
      onDragLeave: (event: DragEvent): void => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        setDrop((was) => (was?.folderId === folder.id ? null : was));
      },
      onDrop: (event: DragEvent): void => {
        if (!takes(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        setDrop(null);
        if (carriesEntries(event.dataTransfer)) {
          actions.moveInto(dragged(event.dataTransfer), target);
        } else if (carriesFiles(event.dataTransfer)) {
          void uploadDropped(event.dataTransfer, target);
        }
      },
    };
  };

  const pressSort = (column: SortColumn): void => {
    const next = sortPressed(sort, column);
    setSort(next);
    keepSort(localStorage, next);
  };

  const parts = [...page.ancestors, page.folder];
  const projectSpace = projectSpaceIn(
    filesSpace,
    parts.map(({ id }) => id),
  );
  const projectOfSpace = projects.data?.find(({ id }) => id === projectSpace?.projectId);

  return (
    <div className="files-folder">
      {picked.length > 0 || (phone && selectMode.on) ? (
        <SelectionBar
          filesSpace={filesSpace}
          toolFolders={toolFolders}
          picked={picked}
          state={selectionState(selection, order)}
          phone={phone}
          actions={actions}
          onPickAll={() => setSelection(allToggled(selection, order))}
          onClear={() => setSelection(NO_SELECTION)}
        />
      ) : (
        <div className="files-folder-bar">
          <Crumbs filesSpace={filesSpace} parts={parts} drop={drop} dropProps={folderDrop} />
          <FindByNameField filesSpace={filesSpace} find={find} />
        </div>
      )}
      {find.finding && <p className="files-find-note">{FIND_BY_NAME_NOTE}</p>}
      {projectSpace !== undefined && (
        <div className="files-project-space-line">
          {PROJECT_SPACE_OF}
          {projectOfSpace !== undefined && <ProjectMark project={projectOfSpace} />}
          <Link to="/projects/$projectId" params={{ projectId: projectSpace.projectId }}>
            {projectSpace.projectName}
          </Link>
        </div>
      )}
      {(found === undefined ? reading : find.reading) && (
        <div
          className="files-reading"
          role="progressbar"
          aria-label={readingFolder(shown.folderName)}
        />
      )}
      <Listing
        filesSpace={filesSpace}
        rows={rows}
        projects={projects.data}
        toolFolders={toolFolders}
        selection={selection}
        boxesShown={boxesShown}
        sort={sort}
        drop={drop}
        linkedPlaces={linkedPlaces}
        actions={actions}
        readMore={found === undefined ? readMore : undefined}
        found={
          found === undefined
            ? undefined
            : {
                where: new Map(
                  (find.hits ?? []).map(({ filesSpaceName, entry }) => [
                    entry.id,
                    foundWhere(filesSpaceName, entry.path),
                  ]),
                ),
                empty: find.hits === undefined ? undefined : findEmptyWords(find.text.trim()),
              }
        }
        own={own}
        onPressSort={pressSort}
        onPickAll={() => setSelection(allToggled(selection, order))}
        onPickBox={(entry, shift) =>
          setSelection(
            shift ? rangeToggled(selection, order, entry.id) : toggled(selection, entry.id),
          )
        }
        onPress={press}
        onOpen={openFromMenu}
        onDragStartRow={(entry, event) => {
          const moving = (selection.picked.has(entry.id) ? picked : [entry]).map(({ id }) => id);
          draggedIds.current = new Set(moving);
          event.dataTransfer.setData(ENTRY_DRAG_TYPE, JSON.stringify(moving));
          event.dataTransfer.effectAllowed = "move";
        }}
        folderDrop={folderDrop}
        listingDrop={{
          onDragOver: (event) => {
            if (found !== undefined) return;
            if (held !== undefined || !carriesFiles(event.dataTransfer)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            if (drop === null || drop.folderId !== undefined) {
              setDrop({ uploadingTo: shown.folderName });
            }
          },
          onDragLeave: (event) => {
            const next = event.relatedTarget;
            if (!(next instanceof Node) || !event.currentTarget.contains(next)) setDrop(null);
          },
          onDrop: (event) => {
            if (found !== undefined) return;
            if (held !== undefined || !carriesFiles(event.dataTransfer)) return;
            event.preventDefault();
            setDrop(null);
            void uploadDropped(event.dataTransfer, shown);
          },
        }}
      />
      {found !== undefined && find.error !== null && (
        <div className="files-read-more-error" role="alert">
          <RefusalAlert title={FIND_NOT_READ} error={find.error} />
        </div>
      )}
      {found === undefined && readError !== undefined && (
        <div className="files-read-more-error" role="alert">
          <RefusalAlert
            title={cantBeRead(shown.folderName)}
            error={readError.error}
            action={
              <Button size="sm" variant="secondary" onClick={readError.tryAgain}>
                {TRY_AGAIN}
              </Button>
            }
          />
        </div>
      )}
      {windows}
      {fileOpen !== null && (
        <FileWindow kind={fileOpen.kind} entry={fileOpen.entry} onClose={() => setFileOpen(null)} />
      )}
    </div>
  );
}

function targetOf(folder: FilesSpaceEntry, filesSpace: FilesSpace): FolderTarget {
  return {
    folderId: folder.path === "" ? null : folder.id,
    folderName: folderNameShown(folder, filesSpace.name),
  };
}

/** The selection without the files and folders gone from the folder. */
function unpicked(selection: Selection, gone: readonly FilesSpaceEntry[]): Selection {
  const goneIds = new Set(gone.map(({ id }) => id));
  return {
    picked: new Set([...selection.picked].filter((id) => !goneIds.has(id))),
    anchor: selection.anchor !== null && goneIds.has(selection.anchor) ? null : selection.anchor,
  };
}

type DropProps = (folder: FilesSpaceEntry) => {
  readonly onDragOver: (event: DragEvent) => void;
  readonly onDragLeave: (event: DragEvent) => void;
  readonly onDrop: (event: DragEvent) => void;
};

/** The folder's path: each part a link and a drop target, the middle ones folded on a long path. */
function Crumbs({
  filesSpace,
  parts,
  drop,
  dropProps,
}: {
  readonly filesSpace: FilesSpace;
  readonly parts: readonly FilesSpaceEntry[];
  readonly drop: DropTarget | null;
  readonly dropProps: DropProps;
}): ReactNode {
  const navigate = useNavigate();
  const nameOf = (part: FilesSpaceEntry): string => folderNameShown(part, filesSpace.name);
  const folded = parts.length > 3 ? parts.slice(1, -2) : [];
  const shownParts = parts.length > 3 ? [parts[0], ...parts.slice(-2)] : parts;
  const current = parts.at(-1);
  const link = (part: FilesSpaceEntry): ReactNode => {
    const className = drop?.folderId === part.id ? "files-crumb ringed" : "files-crumb";
    const shared = { className, ...dropProps(part) };
    return part.path === "" ? (
      <Link {...shared} to="/files-spaces/$filesSpaceId" params={{ filesSpaceId: filesSpace.id }}>
        {nameOf(part)}
      </Link>
    ) : (
      <Link
        {...shared}
        to="/files-spaces/$filesSpaceId/folders/$folderId"
        params={{ filesSpaceId: filesSpace.id, folderId: part.id }}
      >
        {nameOf(part)}
      </Link>
    );
  };
  return (
    <nav className="files-crumbs" aria-label={PATH_CRUMB}>
      {shownParts.map((part, index) => {
        if (part === undefined) return null;
        const isCurrent = part === current;
        return (
          <span key={part.id} className="files-crumb-part">
            {index === 1 && folded.length > 0 && (
              <>
                <FloatingMenu
                  align="start"
                  trigger={
                    <button
                      type="button"
                      className="files-crumb"
                      aria-label={FOLDED_PARTS_LABEL}
                      title={folded.map(nameOf).join(" › ")}
                    >
                      {FOLDED_PARTS}
                    </button>
                  }
                  items={folded.map((foldedPart) => ({
                    label: nameOf(foldedPart),
                    icon: <Icon name="folder" size={14} />,
                    onSelect: () =>
                      void navigate({
                        to: "/files-spaces/$filesSpaceId/folders/$folderId",
                        params: { filesSpaceId: filesSpace.id, folderId: foldedPart.id },
                      }),
                  }))}
                />
                <span className="files-crumb-separator" aria-hidden>
                  ›
                </span>
              </>
            )}
            {isCurrent ? (
              <span className="files-crumb current" aria-current="page">
                {nameOf(part)}
              </span>
            ) : (
              <>
                {link(part)}
                <span className="files-crumb-separator" aria-hidden>
                  ›
                </span>
              </>
            )}
          </span>
        );
      })}
    </nav>
  );
}

/** A row's box, or the head's: picks it, Shift picking the run from the one pressed last. */
function PickBox({
  state,
  label,
  onPick,
}: {
  readonly state: SelectionState;
  readonly label: string;
  readonly onPick: (shift: boolean) => void;
}): ReactNode {
  return (
    <button
      type="button"
      role="checkbox"
      className={`files-pick-box ${state}`}
      aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onPick(event.shiftKey);
      }}
    >
      {state === "all" && <Icon name="check" size={12} strokeWidth={3} />}
      {state === "some" && <Icon name="minus" size={12} strokeWidth={3} />}
    </button>
  );
}

/** Once one is picked, in place of the folder bar (spec screens/files-spaces.md, "Selecting"). */
function SelectionBar({
  filesSpace,
  toolFolders,
  picked,
  state,
  phone,
  actions,
  onPickAll,
  onClear,
}: {
  readonly filesSpace: FilesSpace;
  readonly toolFolders: ReadonlyMap<string, ToolFolder>;
  readonly picked: readonly FilesSpaceEntry[];
  readonly state: SelectionState;
  readonly phone: boolean;
  readonly actions: EntryActions;
  readonly onPickAll: () => void;
  readonly onClear: () => void;
}): ReactNode {
  const zip = picked.length > 1 || picked.some(({ kind }) => kind === "folder");
  const none = picked.length === 0;
  const moveWhy = moveHeld(filesSpace, picked);
  const copyWhy = copyHeld(filesSpace, picked);
  const deleteWhy = deleteHeld(filesSpace, picked, toolFolders);
  return (
    <div
      className={phone ? "files-selection-bar phone" : "files-selection-bar"}
      role="toolbar"
      aria-label={SELECTION_BAR}
    >
      {!phone && <PickBox state={state} label={SELECT_ALL} onPick={onPickAll} />}
      <strong>{selectedWords(picked.length)}</strong>
      <Button
        size="sm"
        variant="secondary"
        iconLeft={<Icon name="download" size={14} />}
        disabled={none}
        onClick={() => actions.download(picked)}
      >
        {zip ? DOWNLOAD_AS_ZIP : DOWNLOAD}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        iconLeft={<Icon name="folder-input" size={14} />}
        disabled={none || moveWhy !== undefined}
        title={moveWhy}
        onClick={() => actions.moveTo(picked)}
      >
        {MOVE_TO}
      </Button>
      {!phone && (
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<Icon name="copy" size={14} />}
          disabled={none || copyWhy !== undefined}
          title={copyWhy}
          onClick={() => actions.copyTo(picked)}
        >
          {COPY_TO}
        </Button>
      )}
      <Button
        size="sm"
        variant="danger-ghost"
        iconLeft={<Icon name="trash-2" size={14} />}
        disabled={none || deleteWhy !== undefined}
        title={deleteWhy}
        onClick={() => actions.delete(picked)}
      >
        {DELETE}
      </Button>
      {phone ? (
        <FloatingMenu
          title={MORE_ACTIONS}
          trigger={<IconButton icon={<Icon name="ellipsis" size={18} />} label={MORE_ACTIONS} />}
          items={[
            {
              label: heldLabel(COPY_TO, copyWhy),
              icon: <Icon name="copy" size={14} />,
              disabled: none || copyWhy !== undefined,
              onSelect: () => actions.copyTo(picked),
            },
          ]}
        />
      ) : (
        <Button size="sm" variant="ghost" className="files-selection-clear" onClick={onClear}>
          {CLEAR}
        </Button>
      )}
    </div>
  );
}

function Listing({
  filesSpace,
  rows,
  projects,
  toolFolders,
  selection,
  boxesShown,
  sort,
  drop,
  linkedPlaces,
  actions,
  readMore,
  found,
  own,
  onPressSort,
  onPickAll,
  onPickBox,
  onPress,
  onOpen,
  onDragStartRow,
  folderDrop,
  listingDrop,
}: {
  readonly filesSpace: FilesSpace;
  readonly rows: readonly FilesSpaceEntry[];
  readonly projects: readonly Project[] | undefined;
  readonly toolFolders: ReadonlyMap<string, ToolFolder>;
  readonly selection: Selection;
  readonly boxesShown: boolean;
  readonly sort: ListingSort;
  readonly drop: DropTarget | null;
  readonly linkedPlaces: ReadonlyMap<string, number>;
  readonly actions: EntryActions;
  readonly readMore?: () => void;
  /** Find by name's matches in place of the folder's rows: each one's Where, by its id. */
  readonly found?: {
    readonly where: ReadonlyMap<string, string>;
    /** The empty state's words; undefined until the first answer. */
    readonly empty: string | undefined;
  };
  /** Whether an entry is the shown Files space's, so picked, dragged and dropped on. */
  readonly own: (entry: FilesSpaceEntry) => boolean;
  readonly onPressSort: (column: SortColumn) => void;
  readonly onPickAll: () => void;
  readonly onPickBox: (entry: FilesSpaceEntry, shift: boolean) => void;
  readonly onPress: (entry: FilesSpaceEntry, event: MouseEvent) => void;
  readonly onOpen: (entry: FilesSpaceEntry) => void;
  readonly onDragStartRow: (entry: FilesSpaceEntry, event: DragEvent) => void;
  readonly folderDrop: DropProps;
  readonly listingDrop: {
    readonly onDragOver: (event: DragEvent<HTMLDivElement>) => void;
    readonly onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
    readonly onDrop: (event: DragEvent<HTMLDivElement>) => void;
  };
}): ReactNode {
  const phone = usePhone();
  const body = useRef<HTMLDivElement>(null);
  const shown = useWindowedRows(body, rows.length, ROW_HEIGHT);
  const order = rows.filter(own).map(({ id }) => id);
  const nearTheEnd = shown.end >= rows.length - READ_AHEAD_ROWS;
  useEffect(() => {
    if (nearTheEnd) readMore?.();
  }, [nearTheEnd, readMore]);
  const header = (column: SortColumn, label: string): ReactNode => {
    // The matches keep the best first, so their headers don't sort.
    if (found !== undefined) {
      return (
        <span role="columnheader" className={`files-cell ${column}`}>
          {label}
        </span>
      );
    }
    const sorted = sort.column === column;
    const next = sorted && sort.direction === "ascending" ? "descending" : "ascending";
    return (
      <span
        role="columnheader"
        className={`files-cell ${column}`}
        aria-sort={sorted ? sort.direction : undefined}
      >
        <button
          type="button"
          className={sorted ? "files-sort on" : "files-sort"}
          title={sortLabel(label, next)}
          onClick={() => onPressSort(column)}
        >
          {label}
          {sorted && (
            <Icon name={sort.direction === "ascending" ? "arrow-up" : "arrow-down"} size={12} />
          )}
        </button>
      </span>
    );
  };
  const classes = [
    "files-listing",
    boxesShown ? "with-boxes" : "without-boxes",
    found !== undefined && "finding",
    drop?.uploadingTo !== undefined && drop.folderId === undefined && "dropping",
  ].filter(Boolean);
  return (
    <div
      className={classes.join(" ")}
      role="table"
      aria-label={LISTING_LABEL}
      aria-rowcount={rows.length + 1}
      onDragOver={listingDrop.onDragOver}
      onDragLeave={listingDrop.onDragLeave}
      onDrop={listingDrop.onDrop}
    >
      {!phone && (
        <div role="row" className="files-row files-head-row" aria-rowindex={1}>
          {boxesShown && (
            <span role="columnheader" className="files-cell box">
              <PickBox
                state={selectionState(selection, order)}
                label={SELECT_ALL}
                onPick={onPickAll}
              />
            </span>
          )}
          {header("name", NAME_COLUMN)}
          {found !== undefined && (
            <span role="columnheader" className="files-cell where">
              {WHERE_COLUMN}
            </span>
          )}
          {header("size", SIZE_COLUMN)}
          {header("modified", MODIFIED_COLUMN)}
          <span role="columnheader" className="files-cell more" />
        </div>
      )}
      {rows.length === 0 ? (
        found === undefined ? (
          <EmptyState compact icon="folder-open" title={EMPTY_FOLDER} />
        ) : (
          found.empty !== undefined && <EmptyState compact icon="search" title={found.empty} />
        )
      ) : (
        <div ref={body} className="files-body" role="rowgroup">
          <div aria-hidden style={{ height: shown.start * shown.rowHeight }} />
          {rows.slice(shown.start, shown.end).map((entry, offset) => (
            <Row
              key={entry.id}
              index={shown.start + offset}
              entry={entry}
              filesSpace={filesSpace}
              project={own(entry) ? projectOf(filesSpace, entry, projects) : undefined}
              toolFolders={toolFolders}
              own={own(entry)}
              where={found?.where.get(entry.id)}
              picked={selection.picked.has(entry.id)}
              boxShown={boxesShown}
              ringed={drop?.folderId === entry.id}
              linkedPlaces={linkedPlaces.get(entry.id) ?? 0}
              actions={actions}
              onPickBox={onPickBox}
              onPress={onPress}
              onOpen={onOpen}
              onDragStart={onDragStartRow}
              folderDrop={folderDrop}
            />
          ))}
          <div aria-hidden style={{ height: (rows.length - shown.end) * shown.rowHeight }} />
        </div>
      )}
      {drop?.uploadingTo !== undefined && (
        <div className="files-drop-pill" role="status">
          <Icon name="upload" size={15} />
          {dropToUpload(drop.uploadingTo)}
        </div>
      )}
    </div>
  );
}

/** The Project whose Project space a folder is, for its mark; undefined for any other. */
function projectOf(
  filesSpace: FilesSpace,
  entry: FilesSpaceEntry,
  projects: readonly Project[] | undefined,
): { readonly name: string; readonly project?: Project } | undefined {
  const projectSpace = filesSpace.projectSpaces.find(({ folderId }) => folderId === entry.id);
  if (projectSpace === undefined) return undefined;
  return {
    name: projectSpace.projectName,
    project: projects?.find(({ id }) => id === projectSpace.projectId),
  };
}

function Row({
  index,
  entry,
  filesSpace,
  project,
  toolFolders,
  own,
  where,
  picked,
  boxShown,
  ringed,
  linkedPlaces,
  actions,
  onPickBox,
  onPress,
  onOpen,
  onDragStart,
  folderDrop,
}: {
  readonly index: number;
  readonly entry: FilesSpaceEntry;
  readonly filesSpace: FilesSpace;
  readonly project: { readonly name: string; readonly project?: Project } | undefined;
  readonly toolFolders: ReadonlyMap<string, ToolFolder>;
  /** Whether it is the shown Files space's; another's is only opened, downloaded or linked. */
  readonly own: boolean;
  /** A match's "<Files space> › <folder path>"; undefined in a folder's listing. */
  readonly where?: string;
  readonly picked: boolean;
  readonly boxShown: boolean;
  readonly ringed: boolean;
  /** How many places link it: its linked mark's number, none while it is 0. */
  readonly linkedPlaces: number;
  readonly actions: EntryActions;
  readonly onPickBox: (entry: FilesSpaceEntry, shift: boolean) => void;
  readonly onPress: (entry: FilesSpaceEntry, event: MouseEvent) => void;
  readonly onOpen: (entry: FilesSpaceEntry) => void;
  readonly onDragStart: (entry: FilesSpaceEntry, event: DragEvent) => void;
  readonly folderDrop: DropProps;
}): ReactNode {
  const phone = usePhone();
  const kind = entryKindShown(entry);
  const size = entrySizeWords(entry);
  const modified = modifiedWords(entry.modifiedAt);
  const classes = ["files-row", picked && "picked", ringed && "ringed"].filter(Boolean);
  const params = { filesSpaceId: entry.filesSpaceId };
  const nameLink =
    entry.kind === "folder" ? (
      <Link
        className="files-name"
        to="/files-spaces/$filesSpaceId/folders/$folderId"
        params={{ ...params, folderId: entry.id }}
        draggable={false}
        onClick={(event) => pressLink(event, entry, onPress, phone && boxShown)}
      >
        {entry.name}
      </Link>
    ) : (
      <Link
        className="files-name"
        to="/files-spaces/$filesSpaceId/files/$fileId"
        params={{ ...params, fileId: entry.id }}
        draggable={false}
        onClick={(event) => pressLink(event, entry, onPress, phone && boxShown)}
      >
        {entry.name}
      </Link>
    );
  return (
    <div
      role="row"
      className={classes.join(" ")}
      aria-rowindex={index + 2}
      aria-selected={boxShown ? picked : undefined}
      data-row-index={index}
      data-testid="files-space-row"
      data-entry-id={entry.id}
      draggable={!phone && own}
      onDragStart={(event) => {
        if (own && inRow(event)) onDragStart(entry, event);
      }}
      {...(own && entry.kind === "folder" && folderDrop(entry))}
      onClick={(event) => {
        if (!inRow(event)) return;
        if (event.target instanceof Element && event.target.closest("button, a, input") !== null) {
          return;
        }
        onPress(entry, event);
      }}
    >
      {boxShown && (
        <span role="cell" className="files-cell box">
          {own && (
            <PickBox
              state={picked ? "all" : "none"}
              label={selectRowLabel(entry.name)}
              onPick={(shift) => onPickBox(entry, shift)}
            />
          )}
        </span>
      )}
      <span role="cell" className="files-cell name">
        <span className={`files-kind kind-${kind}`}>
          <Icon name={ENTRY_KIND_ICONS[kind]} size={phone ? 22 : 18} />
        </span>
        <span className="files-name-words">
          <span className="files-name-line">
            {nameLink}
            <Marks
              filesSpace={filesSpace}
              entry={entry}
              project={project}
              toolFolder={toolFolders.get(entry.id)}
              linkedPlaces={linkedPlaces}
            />
          </span>
          <span className="files-name-second">
            {where !== undefined && `${where} · `}
            {size} · {modified}
          </span>
        </span>
      </span>
      {where !== undefined && (
        <span role="cell" className="files-cell where" title={where}>
          {where}
        </span>
      )}
      <span role="cell" className="files-cell size">
        {size}
      </span>
      <span
        role="cell"
        className="files-cell modified"
        title={entry.modifiedAt === null ? undefined : fullTimeWords(entry.modifiedAt)}
      >
        {modified}
      </span>
      <span role="cell" className="files-cell more">
        <FloatingMenu
          title={entry.name}
          trigger={
            <IconButton
              icon={<Icon name="ellipsis" size={16} />}
              label={rowMoreLabel(entry.name)}
              size={phone ? "lg" : "sm"}
              aria-haspopup="menu"
            />
          }
          items={
            own
              ? rowMenu(entry, kind, filesSpace, toolFolders, actions, onOpen)
              : otherFilesSpaceMenu(entry, kind, actions, onOpen)
          }
        />
      </span>
    </div>
  );
}

/**
 * Whether an event happened in the row itself: one in a mark's popover, drawn on the page's body,
 * still reaches the row through React, and must neither open nor pick it.
 */
function inRow(event: MouseEvent | DragEvent): boolean {
  return event.target instanceof Node && event.currentTarget.contains(event.target);
}

/**
 * A press on the name: with Ctrl, Cmd or Shift, or on a phone in Select mode, it picks, as a press on
 * the row does.
 */
function pressLink(
  event: MouseEvent,
  entry: FilesSpaceEntry,
  onPress: (entry: FilesSpaceEntry, event: MouseEvent) => void,
  picking: boolean,
): void {
  if (!picking && !event.shiftKey && !event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  onPress(entry, event);
}

function Marks({
  filesSpace,
  entry,
  project,
  toolFolder,
  linkedPlaces,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
  readonly project: { readonly name: string; readonly project?: Project } | undefined;
  readonly toolFolder: ToolFolder | undefined;
  readonly linkedPlaces: number;
}): ReactNode {
  if (
    project === undefined &&
    toolFolder === undefined &&
    linkedPlaces === 0 &&
    entry.nameProblems.length === 0
  ) {
    return null;
  }
  return (
    <span className="files-marks">
      {project !== undefined && (
        <PlainMark words={projectSpaceMarkWords(project.name)}>
          {project.project === undefined ? (
            <Icon name="folder-git-2" size={14} />
          ) : (
            <ProjectMark project={project.project} namedOnHover={false} />
          )}
        </PlainMark>
      )}
      {toolFolder !== undefined && <ToolFolderMark toolFolder={toolFolder} />}
      {linkedPlaces > 0 && (
        <LinkedMark filesSpaceId={filesSpace.id} entryId={entry.id} places={linkedPlaces} />
      )}
      {entry.nameProblems.length > 0 && (
        <PlainMark className="files-warning-mark" words={nameRuleWarning(entry.nameProblems)}>
          <Icon name="triangle-alert" size={15} />
        </PlainMark>
      )}
    </span>
  );
}

/** The Tool shelf's icon on the tools' folder, and with the tool's name on a tool's own. */
function ToolFolderMark({ toolFolder }: { readonly toolFolder: ToolFolder }): ReactNode {
  if (toolFolder.kind === "tools-folder") {
    return (
      <PlainMark className="files-tool-mark" words={TOOLS_FOLDER_MARK}>
        <Icon name={TOOL_SHELF_ICON} size={14} />
      </PlainMark>
    );
  }
  return (
    <PlainMark className="files-tool-mark" words={toolFolderMarkWords(toolFolder.toolName)}>
      <Icon name={TOOL_SHELF_ICON} size={14} />
      <span className="files-tool-mark-name">{toolFolder.toolName}</span>
    </PlainMark>
  );
}

/**
 * The More of a match in another Files space, found In all Files spaces: what needs no write there,
 * in the listing's order. Its writes are on its own Files space's page.
 */
function otherFilesSpaceMenu(
  entry: FilesSpaceEntry,
  kind: ReturnType<typeof entryKindShown>,
  actions: EntryActions,
  onOpen: (entry: FilesSpaceEntry) => void,
): MenuItem[] {
  return [
    ...(entry.kind === "folder" || opensInTheApp(kind)
      ? [
          {
            label: OPEN,
            icon: <Icon name="external-link" size={14} />,
            onSelect: () => onOpen(entry),
          },
        ]
      : []),
    {
      label: entry.kind === "folder" ? DOWNLOAD_AS_ZIP : DOWNLOAD,
      icon: <Icon name="download" size={14} />,
      onSelect: () => actions.download([entry]),
    },
    {
      label: COPY_LINK,
      icon: <Icon name="link" size={14} />,
      onSelect: () => actions.copyLink(entry),
    },
    {
      label: HISTORY_TAB,
      icon: <Icon name="history" size={14} />,
      onSelect: () => actions.openHistory(entry),
    },
  ];
}

/** A row's More, in the spec's order, Delete last in the danger look. */
function rowMenu(
  entry: FilesSpaceEntry,
  kind: ReturnType<typeof entryKindShown>,
  filesSpace: FilesSpace,
  toolFolders: ReadonlyMap<string, ToolFolder>,
  actions: EntryActions,
  onOpen: (entry: FilesSpaceEntry) => void,
): MenuItem[] {
  const writeWhy = writesDisabledWords(filesSpace);
  const moveWhy = moveHeld(filesSpace, [entry]);
  const copyWhy = copyHeld(filesSpace, [entry]);
  const deleteWhy = deleteHeld(filesSpace, [entry], toolFolders);
  const items: MenuItem[] = [];
  if (entry.kind === "folder" || opensInTheApp(kind)) {
    items.push({
      label: OPEN,
      icon: <Icon name="external-link" size={14} />,
      onSelect: () => onOpen(entry),
    });
  }
  items.push(
    {
      label: entry.kind === "folder" ? DOWNLOAD_AS_ZIP : DOWNLOAD,
      icon: <Icon name="download" size={14} />,
      onSelect: () => actions.download([entry]),
    },
    {
      label: heldLabel(RENAME, writeWhy),
      icon: <Icon name="pencil" size={14} />,
      disabled: writeWhy !== undefined,
      onSelect: () => actions.rename(entry),
    },
    {
      label: heldLabel(MOVE_TO, moveWhy),
      icon: <Icon name="folder-input" size={14} />,
      disabled: moveWhy !== undefined,
      onSelect: () => actions.moveTo([entry]),
    },
    {
      label: heldLabel(COPY_TO, copyWhy),
      icon: <Icon name="copy" size={14} />,
      disabled: copyWhy !== undefined,
      onSelect: () => actions.copyTo([entry]),
    },
    {
      label: COPY_LINK,
      icon: <Icon name="link" size={14} />,
      onSelect: () => actions.copyLink(entry),
    },
    {
      label: HISTORY_TAB,
      icon: <Icon name="history" size={14} />,
      onSelect: () => actions.openHistory(entry),
    },
    { divider: true },
    {
      label: heldLabel(DELETE, deleteWhy),
      icon: <Icon name="trash-2" size={14} />,
      danger: true,
      disabled: deleteWhy !== undefined,
      onSelect: () => actions.delete([entry]),
    },
  );
  return items;
}
