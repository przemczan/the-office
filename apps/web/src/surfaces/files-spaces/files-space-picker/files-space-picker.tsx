import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";
import {
  filesSpacePathRefusals,
  type FilesSpace,
  type FilesSpaceEntry,
  type FilesSpaceFolderPage,
  type FilesSpaceWriteRefusal,
  type Project,
} from "@the-office/contracts";
import {
  Alert,
  Button,
  Dialog,
  Icon,
  Input,
  PlainMark,
  usePhone,
  type DialogStep,
} from "@the-office/ui";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { RefusedAs } from "../../../api/api-client.ts";
import {
  filesSpaceQueries,
  makeFolder,
  ROOT_FOLDER,
  tryConnectionAgain,
} from "../../../api/files.ts";
import { projectQueries } from "../../../api/projects.ts";
import { ProjectMark } from "../../../shell/project-mark.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import {
  ENTRY_KIND_ICONS,
  entryKindShown,
  entrySizeWords,
  modifiedWords,
  STORAGE_KIND_ICONS,
} from "../files-spaces-words.ts";
import "./files-space-picker.css";
import {
  beingCopiedWords,
  cantBeRead,
  EMPTY_FOLDER,
  FILES_SPACES_GROUP,
  FILES_SPACES_UNREADABLE,
  FOLDER_CRUMB,
  listingLabel,
  MAKE_FOLDER,
  NAME_FIELD,
  NAME_NEEDED,
  nameAlreadyInFolder,
  NEW_FOLDER,
  newFolderIn,
  NO_FILES_SPACE,
  OPEN_SETTINGS,
  pickerFolderPathWords,
  PLACES,
  PROJECT_SPACES_GROUP,
  readingFolder,
  SHOW_MORE,
  TRY_AGAIN,
  TRYING_AGAIN,
  unreachableTitle,
  unreachableWords,
} from "./files-space-picker-words.ts";

/** A folder chosen in the picker: its Files space and folder, null for the root. */
export interface PickedFolder {
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly folderId: string | null;
  /** The folder's name, the Files space's name for its root. */
  readonly folderName: string;
}

export interface FilesSpacePickerProps {
  readonly title: string;
  readonly chooseLabel: string;
  readonly startAt: { readonly filesSpaceId: string; readonly folderId: string | null };
  /** Words saying why a folder can't be chosen (such as a folder being moved into itself), or undefined. */
  readonly refuse?: (folder: PickedFolder & { readonly path: string }) => string | undefined;
  readonly onChoose: (folder: PickedFolder) => void;
  readonly onClose: () => void;
}

interface Shown {
  readonly filesSpaceId: string;
  /** Null for the root. */
  readonly folderId: string | null;
}

/** A Project space as the Places list shows it. */
interface ProjectSpacePlace {
  readonly filesSpace: FilesSpace;
  readonly projectId: string;
  readonly projectName: string;
  readonly folderId: string;
}

/**
 * The Files space picker choosing a folder (screens/files-space-picker.md, "Choosing a folder"): for
 * Move to… and Copy to…, the Places beside a folder's folders, its files dimmed; the folder shown is
 * the one chosen by the bar's main action.
 */
export function FilesSpacePicker({
  title,
  chooseLabel,
  startAt,
  refuse,
  onChoose,
  onClose,
}: FilesSpacePickerProps): ReactNode {
  const phone = usePhone();
  const queryClient = useQueryClient();
  const [shown, setShown] = useState<Shown>(startAt);
  const [showingPlaces, setShowingPlaces] = useState(false);
  const [newFolderName, setNewFolderName] = useState<string | undefined>(undefined);
  const [newFolderRefusal, setNewFolderRefusal] = useState<string | undefined>(undefined);
  const filesSpaces = useQuery(filesSpaceQueries.list());
  const projects = useQuery(projectQueries.list());
  const filesSpace = filesSpaces.data?.find(({ id }) => id === shown.filesSpaceId);
  const reachable = filesSpace !== undefined && filesSpace.unreachable === null;
  const folder = useInfiniteQuery({
    ...filesSpaceQueries.folder(shown.filesSpaceId, shown.folderId ?? ROOT_FOLDER),
    enabled: reachable,
  });
  const trying = useMutation({
    mutationFn: () => tryConnectionAgain(shown.filesSpaceId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey }),
  });
  const firstPage = folder.data?.pages[0];
  const folderEntry = firstPage?.folder;
  const folderName =
    folderEntry === undefined || filesSpace === undefined
      ? (filesSpace?.name ?? "")
      : folderEntry.path === ""
        ? filesSpace.name
        : folderEntry.name;
  const picked: (PickedFolder & { readonly path: string }) | undefined =
    filesSpace !== undefined && folderEntry !== undefined
      ? {
          filesSpaceId: filesSpace.id,
          filesSpaceName: filesSpace.name,
          folderId: folderEntry.path === "" ? null : folderEntry.id,
          folderName,
          path: folderEntry.path,
        }
      : undefined;

  const open = (next: Shown): void => {
    setShown(next);
    setShowingPlaces(false);
  };
  const openParent = (): void => {
    const parent = firstPage?.ancestors.at(-1);
    if (parent === undefined) return;
    open({ filesSpaceId: shown.filesSpaceId, folderId: parent.path === "" ? null : parent.id });
  };

  const making = useMutation({
    mutationFn: (name: string) =>
      makeFolder(shown.filesSpaceId, picked?.folderId ?? null, name.trim()),
    onSuccess: ({ entry }) => {
      setNewFolderName(undefined);
      setNewFolderRefusal(undefined);
      if (entry !== null) open({ filesSpaceId: entry.filesSpaceId, folderId: entry.id });
    },
    onError: (error, name) => {
      setNewFolderRefusal(newFolderRefusalWords(error, name.trim(), folderName));
    },
  });

  const refusal = refusalOf(filesSpace, picked, refuse);
  const canMakeFolder = picked !== undefined && reachable && filesSpace.copy === null;
  const startNewFolder = (): void => {
    setNewFolderName("");
    setNewFolderRefusal(undefined);
  };

  if (filesSpaces.data !== undefined && filesSpaces.data.length === 0) {
    return (
      <Dialog size="medium" title={title} unsavedChanges={false} onClose={onClose}>
        <p className="dialog-text">{NO_FILES_SPACE}</p>
        <p className="dialog-text">
          <a href="/settings/files-spaces">{OPEN_SETTINGS}</a>
        </p>
      </Dialog>
    );
  }

  const nameRefusal =
    newFolderName === undefined ? undefined : namingRefusal(newFolderName, picked?.path ?? "");
  const step: DialogStep | undefined =
    newFolderName === undefined
      ? undefined
      : {
          content: (
            <form
              className="files-space-picker-new-folder"
              onSubmit={(event) => {
                event.preventDefault();
                if (nameRefusal === undefined && !making.isPending) making.mutate(newFolderName);
              }}
            >
              <p className="files-space-picker-step-title">{newFolderIn(folderName)}</p>
              <Input
                label={NAME_FIELD}
                placeholder={NEW_FOLDER}
                value={newFolderName}
                autoFocus
                error={newFolderRefusal ?? (newFolderName.trim() === "" ? undefined : nameRefusal)}
                onChange={(event) => {
                  setNewFolderName(event.target.value);
                  setNewFolderRefusal(undefined);
                }}
              />
            </form>
          ),
          actions: (
            <Button
              variant="primary"
              disabled={nameRefusal !== undefined || newFolderRefusal !== undefined}
              title={nameRefusal ?? newFolderRefusal}
              loading={making.isPending}
              onClick={() => making.mutate(newFolderName)}
            >
              {MAKE_FOLDER}
            </Button>
          ),
          onCancel: () => {
            setNewFolderName(undefined);
            setNewFolderRefusal(undefined);
          },
        };

  const places = (
    <PlacesList
      filesSpaces={filesSpaces.data ?? []}
      projects={projects.data}
      shown={shown}
      ancestorIds={firstPage?.ancestors.map(({ id }) => id) ?? []}
      shownFolderId={folderEntry?.id}
      onOpen={open}
    />
  );

  const folderColumn = (
    <div className="files-space-picker-folder">
      <div className="files-space-picker-top">
        <nav className="files-space-picker-crumbs" aria-label={FOLDER_CRUMB}>
          {phone && (
            <>
              <button
                type="button"
                className="files-space-picker-crumb"
                onClick={() => setShowingPlaces(true)}
              >
                <Icon name="chevron-left" size={14} />
                {PLACES}
              </button>
              <span className="files-space-picker-crumb-gap" aria-hidden="true">
                ›
              </span>
            </>
          )}
          {firstPage?.ancestors.map((ancestor) => (
            <span key={ancestor.id} className="files-space-picker-crumb-part">
              <button
                type="button"
                className="files-space-picker-crumb"
                onClick={() =>
                  open({
                    filesSpaceId: shown.filesSpaceId,
                    folderId: ancestor.path === "" ? null : ancestor.id,
                  })
                }
              >
                {ancestor.path === "" ? (filesSpace?.name ?? "") : ancestor.name}
              </button>
              <span className="files-space-picker-crumb-gap" aria-hidden="true">
                ›
              </span>
            </span>
          ))}
          <span className="files-space-picker-crumb current" aria-current="page">
            {folderName}
          </span>
        </nav>
        {!phone && (
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Icon name="folder-plus" size={14} />}
            disabled={!canMakeFolder}
            onClick={startNewFolder}
          >
            {NEW_FOLDER}
          </Button>
        )}
      </div>
      <FolderRows
        filesSpace={filesSpace}
        folderName={folderName}
        folder={folder}
        trying={trying}
        onOpen={(entry) => open({ filesSpaceId: shown.filesSpaceId, folderId: entry.id })}
        onOpenParent={openParent}
      />
    </div>
  );

  return (
    <Dialog
      size="medium"
      keepsHeight
      title={title}
      unsavedChanges={newFolderName !== undefined && newFolderName !== ""}
      step={step}
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          disabled={picked === undefined || refusal !== undefined}
          title={
            refusal ??
            (picked === undefined
              ? undefined
              : pickerFolderPathWords(picked.filesSpaceName, picked.path))
          }
          onClick={() => {
            if (picked === undefined || refusal !== undefined) return;
            const { path: _path, ...chosen } = picked;
            onChoose(chosen);
          }}
        >
          {chooseLabel}
        </Button>
      }
      moreActions={
        phone
          ? [{ label: NEW_FOLDER, disabled: !canMakeFolder, onSelect: startNewFolder }]
          : undefined
      }
    >
      <div className={`files-space-picker${phone ? " phone" : ""}`}>
        {filesSpaces.error && (
          <RefusalAlert title={FILES_SPACES_UNREADABLE} error={filesSpaces.error} />
        )}
        {phone ? (
          showingPlaces ? (
            places
          ) : (
            folderColumn
          )
        ) : (
          <>
            {places}
            {folderColumn}
          </>
        )}
      </div>
    </Dialog>
  );
}

function PlacesList({
  filesSpaces,
  projects,
  shown,
  ancestorIds,
  shownFolderId,
  onOpen,
}: {
  readonly filesSpaces: readonly FilesSpace[];
  readonly projects: readonly Project[] | undefined;
  readonly shown: Shown;
  readonly ancestorIds: readonly string[];
  readonly shownFolderId: string | undefined;
  readonly onOpen: (shown: Shown) => void;
}): ReactNode {
  const projectSpaces: ProjectSpacePlace[] = filesSpaces
    .flatMap((filesSpace) => filesSpace.projectSpaces.map((space) => ({ filesSpace, ...space })))
    .toSorted((one, other) => one.projectName.localeCompare(other.projectName));
  // While the folder shown is a Project space or inside one, its Project's row is tinted instead.
  const shownProjectSpace = projectSpaces.find(
    ({ filesSpace, folderId }) =>
      filesSpace.id === shown.filesSpaceId &&
      (folderId === shownFolderId || folderId === shown.folderId || ancestorIds.includes(folderId)),
  );
  return (
    <nav className="files-space-picker-places" aria-label={PLACES}>
      {projectSpaces.length > 0 && (
        <>
          <h3 className="files-space-picker-group">{PROJECT_SPACES_GROUP}</h3>
          <ul>
            {projectSpaces.map((space) => {
              const project = projects?.find(({ id }) => id === space.projectId);
              const on = space === shownProjectSpace;
              return (
                <li key={space.projectId} className={`files-space-picker-place${on ? " on" : ""}`}>
                  <button
                    type="button"
                    aria-current={on ? "location" : undefined}
                    onClick={() =>
                      onOpen({ filesSpaceId: space.filesSpace.id, folderId: space.folderId })
                    }
                  >
                    {project ? (
                      <ProjectMark project={project} namedOnHover={false} />
                    ) : (
                      <Icon name="folder" size={16} />
                    )}
                    <span className="files-space-picker-place-words">
                      <span className="files-space-picker-place-name">{space.projectName}</span>
                      <span className="files-space-picker-place-line">{space.filesSpace.name}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <h3 className="files-space-picker-group">{FILES_SPACES_GROUP}</h3>
      <ul>
        {filesSpaces.map((filesSpace) => {
          const on = shownProjectSpace === undefined && filesSpace.id === shown.filesSpaceId;
          return (
            <li key={filesSpace.id} className={`files-space-picker-place${on ? " on" : ""}`}>
              <button
                type="button"
                aria-current={on ? "location" : undefined}
                onClick={() => onOpen({ filesSpaceId: filesSpace.id, folderId: null })}
              >
                <Icon name={STORAGE_KIND_ICONS[filesSpace.storage.kind]} size={16} />
                <span className="files-space-picker-place-words">
                  <span className="files-space-picker-place-name">{filesSpace.name}</span>
                </span>
              </button>
              {filesSpace.unreachable !== null ? (
                <PlainMark words={unreachableWords(filesSpace.name)} className="danger">
                  <Icon name="circle-alert" size={14} />
                </PlainMark>
              ) : (
                filesSpace.copy !== null && (
                  <PlainMark words={beingCopiedWords(filesSpace.name)} className="info">
                    <Icon name="info" size={14} />
                  </PlainMark>
                )
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function FolderRows({
  filesSpace,
  folderName,
  folder,
  trying,
  onOpen,
  onOpenParent,
}: {
  readonly filesSpace: FilesSpace | undefined;
  readonly folderName: string;
  readonly folder: UseInfiniteQueryResult<InfiniteData<FilesSpaceFolderPage>>;
  readonly trying: { readonly isPending: boolean; readonly error: Error | null; mutate(): void };
  readonly onOpen: (entry: FilesSpaceEntry) => void;
  readonly onOpenParent: () => void;
}): ReactNode {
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
    return (
      <p className="files-space-picker-state files-space-picker-quiet">
        {readingFolder(folderName)}
      </p>
    );
  }
  const entries = foldersFirst(folder.data.pages.flatMap(({ entries: page }) => page));
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== "Backspace" || event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    onOpenParent();
  };
  return (
    // Backspace anywhere in the listing opens the parent, as the spec's keys say.
    <div className="files-space-picker-rows" onKeyDown={onKeyDown}>
      {entries.length === 0 ? (
        <p className="files-space-picker-state files-space-picker-quiet">{EMPTY_FOLDER}</p>
      ) : (
        <ul aria-label={listingLabel(folderName)}>
          {entries.map((entry) => (
            <li
              key={entry.id}
              className={`files-space-picker-row${entry.kind === "file" ? " dim" : ""}`}
            >
              <Icon name={ENTRY_KIND_ICONS[entryKindShown(entry)]} size={16} />
              {entry.kind === "folder" ? (
                <button
                  type="button"
                  className="files-space-picker-open"
                  onClick={() => onOpen(entry)}
                >
                  {entry.name}
                </button>
              ) : (
                <span className="files-space-picker-name" aria-disabled="true">
                  {entry.name}
                </span>
              )}
              <span className="files-space-picker-number">{entrySizeWords(entry)}</span>
              <span className="files-space-picker-number">{modifiedWords(entry.modifiedAt)}</span>
            </li>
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
    </div>
  );
}

/** Folders first, each part in the order the service sorted it, by name. */
function foldersFirst(entries: readonly FilesSpaceEntry[]): FilesSpaceEntry[] {
  return [
    ...entries.filter(({ kind }) => kind === "folder"),
    ...entries.filter(({ kind }) => kind === "file"),
  ];
}

/** Why the folder shown can't be chosen, or undefined when it can. */
function refusalOf(
  filesSpace: FilesSpace | undefined,
  picked: (PickedFolder & { readonly path: string }) | undefined,
  refuse: FilesSpacePickerProps["refuse"],
): string | undefined {
  if (filesSpace === undefined) return undefined;
  if (filesSpace.unreachable !== null) return unreachableWords(filesSpace.name);
  if (filesSpace.copy !== null) return beingCopiedWords(filesSpace.name);
  return picked === undefined ? undefined : refuse?.(picked);
}

/** Why a new folder's name can't be made, by the name rule, or undefined when it can. */
function namingRefusal(name: string, parentPath: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed === "") return NAME_NEEDED;
  return filesSpacePathRefusals(parentPath === "" ? trimmed : `${parentPath}/${trimmed}`)[0];
}

function newFolderRefusalWords(error: Error, name: string, folderName: string): string {
  if (error instanceof RefusedAs) {
    const refusal = (error as RefusedAs<FilesSpaceWriteRefusal>).refusal;
    if (refusal.kind === "name-already-there") return nameAlreadyInFolder(name, folderName);
    return refusal.message;
  }
  return error.message;
}
