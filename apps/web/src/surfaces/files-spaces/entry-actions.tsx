import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  filesSpaceNameProblems,
  FILES_SPACE_NAME_PROBLEM_WORDS,
  sameFilesSpaceName,
  type FilesSpace,
  type FilesSpaceBinItem,
  type FilesSpaceEntry,
  type FilesSpaceOnClash,
  type FilesSpaceWriteRefusal,
  type FilesSpaceWritten,
} from "@the-office/contracts";
import { useNavigate } from "@tanstack/react-router";
import { Button, Dialog, Icon, Input } from "@the-office/ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { RefusedAs } from "../../api/api-client.ts";
import {
  copyEntry,
  deleteEntry,
  fileContentUrl,
  filesSpaceQueries,
  makeFolder,
  moveEntry,
  restoreFromBin,
  ROOT_FOLDER,
  zipUrl,
  type Transfer,
} from "../../api/files.ts";
import { useCopyText } from "../../shell/copy-text.ts";
import {
  useFilesSpaceProgress,
  type FilesSpaceProgress,
  type TrackedTransfer,
} from "../../shell/files-spaces/files-space-progress-context.ts";
import {
  FilesSpacePicker,
  type PickedFolder,
} from "../../shell/files-space-picker/files-space-picker.tsx";
import type { ClashWrite } from "../../shell/files-spaces/files-space-words.ts";
import { useNotices, useToast } from "../../shell/toasts.tsx";
import {
  ALREADY_THERE,
  copiedToast,
  COPY_HERE,
  copyTitle,
  DELETE,
  deleteLinkedWords,
  deleteTitle,
  deleteToolFoldersWords,
  deleteWords,
  folderMadeToast,
  INTO_ITSELF,
  LINK_COPIED,
  linkNotCopied,
  MAKE_FOLDER,
  movedToast,
  movedToBinToast,
  MOVE_HERE,
  moveTitle,
  NAME_FIELD,
  NAME_NEEDED,
  nameAlreadyInFolder,
  namesListed,
  NEW_FOLDER_PLACEHOLDER,
  newFolderTitle,
  notDeletedToast,
  notRestoredToast,
  parentNameOf,
  parentPathOf,
  projectSpaceNotDeletedWords,
  RENAME,
  RENAME_FIRST,
  renamedToast,
  renameFirstNamed,
  renameTitle,
  restoredToast,
  TOOL_SHELF_ICON,
  toolsFolderNotDeletedWords,
  UNDO,
  unreachableActionWords,
  writesDisabledWords,
} from "./files-spaces-words.ts";
import { useFilesSpaceSettings } from "./open-files-space.tsx";
import { useToolsKeptIn, type ToolFolder } from "./tool-folders.ts";

// The actions on a Files space's files and folders (spec screens/files-spaces.md, "Listing", "New
// folder", "Rename", "Delete", "Dragging", "A name already there"), shared by the listing, the head
// and a file's page, with the windows they open.

/** A folder of the open Files space, as words name it: the Files space's name for its root. */
export interface FolderTarget {
  /** Null for the root. */
  readonly folderId: string | null;
  readonly folderName: string;
}

export interface EntryActions {
  rename(entry: FilesSpaceEntry): void;
  moveTo(entries: readonly FilesSpaceEntry[]): void;
  copyTo(entries: readonly FilesSpaceEntry[]): void;
  /** Into the bin, with the toast's Undo. */
  delete(entries: readonly FilesSpaceEntry[]): void;
  copyLink(entry: FilesSpaceEntry): void;
  /**
   * Moves them into a folder of this Files space at once, as a drop of rows does; those already in
   * it, and a folder dropped into itself or below, are left where they are.
   */
  moveInto(
    entries: readonly FilesSpaceEntry[],
    folder: FolderTarget & { readonly path: string },
  ): void;
  /** Opens New folder for a folder of this Files space. */
  newFolder(folder: FolderTarget): void;
  /** A file downloads under its name; a folder, or several, as one zip. */
  download(entries: readonly FilesSpaceEntry[]): void;
  /** The History tab narrowed to a folder and all below it, or to one file. */
  openHistory(entry: FilesSpaceEntry): void;
}

type OpenWindow =
  | { readonly kind: "new-folder"; readonly folder: FolderTarget }
  | { readonly kind: "rename"; readonly entry: FilesSpaceEntry }
  | { readonly kind: "delete"; readonly entries: readonly FilesSpaceEntry[] }
  | { readonly kind: "move" | "copy"; readonly entries: readonly FilesSpaceEntry[] };

/** A menu item's label, saying on hover why it is disabled. */
export function heldLabel(label: string, why: string | undefined): ReactNode {
  return why === undefined ? label : <span title={why}>{label}</span>;
}

/** Why the files and folders can't be moved, or undefined: a write held, or a name to rename. */
export function moveHeld(
  filesSpace: FilesSpace,
  entries: readonly FilesSpaceEntry[],
): string | undefined {
  return writesDisabledWords(filesSpace) ?? nameRuleHeld(entries);
}

/**
 * Why they can't be copied, or undefined. A Files space being copied still copies out, as that only
 * reads it; an Unreachable one can't be read.
 */
export function copyHeld(
  filesSpace: FilesSpace,
  entries: readonly FilesSpaceEntry[],
): string | undefined {
  if (filesSpace.unreachable !== null) return unreachableActionWords(filesSpace.name);
  return nameRuleHeld(entries);
}

/**
 * Why they can't be deleted, or undefined: a write held, or a Project space's folder or the tools'
 * folder among them. A folder holding either deeper down isn't known here; the service refuses it.
 */
export function deleteHeld(
  filesSpace: FilesSpace,
  entries: readonly FilesSpaceEntry[],
  toolFolders: ReadonlyMap<string, ToolFolder>,
): string | undefined {
  const held = writesDisabledWords(filesSpace);
  if (held !== undefined) return held;
  for (const entry of entries) {
    const projectSpace = filesSpace.projectSpaces.find(({ folderId }) => folderId === entry.id);
    if (projectSpace !== undefined) {
      return projectSpaceNotDeletedWords(entry.name, projectSpace.projectName);
    }
    if (toolFolders.get(entry.id)?.kind === "tools-folder") {
      return toolsFolderNotDeletedWords(filesSpace.name, entry.path);
    }
  }
  return undefined;
}

function nameRuleHeld(entries: readonly FilesSpaceEntry[]): string | undefined {
  const broken = entries.find((entry) => entry.nameProblems.length > 0);
  if (broken === undefined) return undefined;
  return entries.length === 1 ? RENAME_FIRST : renameFirstNamed(broken.name);
}

/** Whether `path` is the folder `folder` or below it. */
function isAtOrBelow(path: string, folder: Pick<FilesSpaceEntry, "kind" | "path">): boolean {
  return folder.kind === "folder" && (path === folder.path || path.startsWith(`${folder.path}/`));
}

/** The address a file's or folder's link opens. */
export function entryPath(
  filesSpaceId: string,
  entry: Pick<FilesSpaceEntry, "id" | "kind">,
): string {
  const part = entry.kind === "folder" ? "folders" : "files";
  return `/files-spaces/${encodeURIComponent(filesSpaceId)}/${part}/${encodeURIComponent(entry.id)}`;
}

/** The address a download of the files and folders reads. */
export function downloadUrl(filesSpaceId: string, entries: readonly FilesSpaceEntry[]): string {
  const [only] = entries;
  if (entries.length === 1 && only !== undefined && only.kind === "file") {
    return fileContentUrl(filesSpaceId, only.id, { download: true });
  }
  return zipUrl(
    filesSpaceId,
    entries.map(({ id }) => id),
  );
}

function startDownload(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

/** The refusal of a write, as the service gave it; undefined for any other failure. */
export function writeRefusalOf(error: unknown): FilesSpaceWriteRefusal | undefined {
  if (!(error instanceof RefusedAs)) return undefined;
  const refusal = (error as RefusedAs<FilesSpaceWriteRefusal>).refusal;
  return typeof refusal === "object" && refusal !== null && "kind" in refusal ? refusal : undefined;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Reads the Files space's folders, pages and bin again after a write, before its event arrives. */
function refreshFilesSpace(queryClient: QueryClient, filesSpaceId: string): void {
  for (const key of [
    filesSpaceQueries.folder(filesSpaceId, ROOT_FOLDER).queryKey.slice(0, 2),
    filesSpaceQueries.entry(filesSpaceId, "").queryKey.slice(0, 2),
    filesSpaceQueries.bin(filesSpaceId).queryKey.slice(0, 2),
  ]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

/**
 * Writes each in turn, asking "A name already there" when one is refused as a name its folder
 * holds and trying it again with the choice; a choice "for the rest" answers the clashes after it.
 * Closing the window cancels what is still to go. Answers how many were written.
 */
async function writeEach<Item>(
  items: readonly Item[],
  progress: FilesSpaceProgress,
  clash: {
    readonly write: ClashWrite;
    readonly nameOf: (item: Item) => string;
    readonly entryKindOf: (item: Item) => "file" | "folder";
    readonly folderNameOf: (item: Item) => string;
  },
  write: (item: Item, onClash: FilesSpaceOnClash) => Promise<"written" | "skipped">,
  failed: (item: Item, reason: string) => void,
): Promise<number> {
  let forTheRest: FilesSpaceOnClash | undefined;
  let written = 0;
  for (const [index, item] of items.entries()) {
    let onClash: FilesSpaceOnClash = forTheRest ?? "ask";
    for (;;) {
      try {
        if ((await write(item, onClash)) === "written") written += 1;
        break;
      } catch (error) {
        if (onClash === "ask" && writeRefusalOf(error)?.kind === "name-already-there") {
          const answer = await progress.askClash({
            name: clash.nameOf(item),
            entryKind: clash.entryKindOf(item),
            folderName: clash.folderNameOf(item),
            write: clash.write,
            moreCount: items.length - index - 1,
          });
          if (answer === null) return written;
          onClash = answer.choice;
          if (answer.forTheRest) forTheRest = answer.choice;
          continue;
        }
        failed(item, reasonOf(error));
        break;
      }
    }
  }
  return written;
}

/**
 * The actions on a Files space's files and folders, and the windows they open (New folder, Rename,
 * Delete, the picker for Move to… and Copy to…), which the caller renders once. `folderId` is the
 * folder shown, where the picker opens; the root when left out. `onGone` hears of the files and
 * folders a Delete or a Move has taken out of their folder, once it is done.
 */
export function useEntryActions(
  filesSpace: FilesSpace,
  {
    folderId = null,
    onGone,
  }: {
    readonly folderId?: string | null;
    readonly onGone?: (entries: readonly FilesSpaceEntry[]) => void;
  } = {},
): {
  readonly actions: EntryActions;
  readonly windows: ReactNode;
} {
  const [open, setOpen] = useState<OpenWindow | null>(null);
  const progress = useFilesSpaceProgress();
  const queryClient = useQueryClient();
  const showToast = useToast();
  const notices = useNotices();
  const copyText = useCopyText();
  const navigate = useNavigate();
  const close = (): void => setOpen(null);

  const transfer = async (
    kind: "move" | "copy",
    entries: readonly FilesSpaceEntry[],
    to: Pick<PickedFolder, "filesSpaceId" | "folderId" | "folderName">,
  ): Promise<void> => {
    const send = kind === "move" ? moveEntry : copyEntry;
    // One row of the progress panel each, kept across a clash's answer and its try again.
    const unfinished = new Map<string, TrackedTransfer>();
    const written = await writeEach(
      entries,
      progress,
      {
        write: kind,
        nameOf: (entry) => entry.name,
        entryKindOf: (entry) => entry.kind,
        folderNameOf: () => to.folderName,
      },
      async (entry, onClash) => {
        const tracked =
          unfinished.get(entry.id) ??
          progress.trackTransfer({
            kind,
            filesSpaceId: filesSpace.id,
            name: entry.name,
            entryKind: entry.kind,
            toFolderName: to.folderName,
          });
        unfinished.set(entry.id, tracked);
        const sent: Transfer = {
          toFolderId: to.folderId,
          ...(to.filesSpaceId !== filesSpace.id && { toFilesSpaceId: to.filesSpaceId }),
          onClash,
          transferId: tracked.transferId,
        };
        let answer: FilesSpaceWritten;
        try {
          answer = await send(filesSpace.id, entry.id, sent);
        } catch (error) {
          // A clash to ask about is no failure: its row waits for the answer's try.
          if (onClash !== "ask" || writeRefusalOf(error)?.kind !== "name-already-there") {
            unfinished.delete(entry.id);
            tracked.fail(reasonOf(error));
          }
          throw error;
        }
        unfinished.delete(entry.id);
        tracked.finish(answer.entry === null ? "skipped" : "done");
        return answer.entry === null ? "skipped" : "written";
      },
      () => undefined,
    );
    // Closing "A name already there" cancels what is still to go.
    for (const tracked of unfinished.values()) tracked.finish("skipped");
    if (kind === "move") onGone?.(entries);
    refreshFilesSpace(queryClient, filesSpace.id);
    if (to.filesSpaceId !== filesSpace.id) refreshFilesSpace(queryClient, to.filesSpaceId);
    if (written > 0) {
      showToast(
        kind === "move" ? movedToast(written, to.folderName) : copiedToast(written, to.folderName),
      );
    }
  };

  const undoDelete = async (
    deleted: readonly { readonly entry: FilesSpaceEntry; readonly binItem: FilesSpaceBinItem }[],
  ): Promise<void> => {
    const restored = await writeEach(
      deleted,
      progress,
      {
        write: "restore",
        nameOf: ({ entry }) => entry.name,
        entryKindOf: ({ entry }) => entry.kind,
        folderNameOf: ({ entry }) => parentNameOf(entry.path, filesSpace.name),
      },
      async ({ binItem }, onClash) => {
        const answer = await restoreFromBin(filesSpace.id, binItem.id, { onClash });
        return answer.entry === null ? "skipped" : "written";
      },
      ({ entry }, reason) => showToast(notRestoredToast(entry.name, reason)),
    );
    refreshFilesSpace(queryClient, filesSpace.id);
    if (restored > 0) showToast(restoredToast(restored));
  };

  const deleteAll = async (entries: readonly FilesSpaceEntry[]): Promise<void> => {
    const deleted: { entry: FilesSpaceEntry; binItem: FilesSpaceBinItem }[] = [];
    for (const entry of entries) {
      try {
        const binItem = await deleteEntry(filesSpace.id, entry.id, entry.changeTag ?? undefined);
        deleted.push({ entry, binItem });
      } catch (error) {
        showToast(notDeletedToast(entry.name, reasonOf(error)));
      }
    }
    refreshFilesSpace(queryClient, filesSpace.id);
    if (deleted.length === 0) return;
    onGone?.(deleted.map(({ entry }) => entry));
    const key = `files-space-delete-${deleted[0]?.binItem.id ?? ""}`;
    notices.show({
      key,
      title: movedToBinToast(deleted.map(({ entry }) => entry.name)),
      description: (
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<Icon name="undo-2" size={14} />}
          onClick={() => {
            notices.dismiss(key);
            void undoDelete(deleted);
          }}
        >
          {UNDO}
        </Button>
      ),
    });
  };

  const actions: EntryActions = {
    rename: (entry) => setOpen({ kind: "rename", entry }),
    moveTo: (entries) => setOpen({ kind: "move", entries }),
    copyTo: (entries) => setOpen({ kind: "copy", entries }),
    delete: (entries) => setOpen({ kind: "delete", entries }),
    copyLink: (entry) => {
      // By the entry's own Files space: search by name in all of them lists others' entries too.
      const url = new URL(entryPath(entry.filesSpaceId, entry), window.location.origin).href;
      copyText(url, { copied: LINK_COPIED, notCopied: linkNotCopied(url) });
    },
    moveInto: (entries, folder) => {
      const moving = entries.filter(
        (entry) => parentPathOf(entry.path) !== folder.path && !isAtOrBelow(folder.path, entry),
      );
      if (moving.length === 0) return;
      const held = moveHeld(filesSpace, moving);
      if (held !== undefined) {
        showToast(held);
        return;
      }
      void transfer("move", moving, { filesSpaceId: filesSpace.id, ...folder });
    },
    newFolder: (folder) => setOpen({ kind: "new-folder", folder }),
    download: (entries) => {
      const [first] = entries;
      if (first !== undefined) startDownload(downloadUrl(first.filesSpaceId, entries));
    },
    openHistory: (entry) =>
      void navigate({
        to: "/files-spaces/$filesSpaceId/history",
        params: { filesSpaceId: entry.filesSpaceId },
        search: entry.kind === "folder" ? { folder: entry.id } : { file: entry.id },
      }),
  };

  const windows = ((): ReactNode => {
    if (open === null) return null;
    switch (open.kind) {
      case "new-folder":
        return <NewFolderWindow filesSpace={filesSpace} folder={open.folder} onClose={close} />;
      case "rename":
        return <RenameWindow filesSpace={filesSpace} entry={open.entry} onClose={close} />;
      case "delete":
        return (
          <DeleteWindow
            filesSpace={filesSpace}
            entries={open.entries}
            onClose={close}
            onDelete={() => {
              close();
              void deleteAll(open.entries);
            }}
          />
        );
      case "move":
      case "copy": {
        const { kind, entries } = open;
        const names = entries.map(({ name }) => name);
        return (
          <FilesSpacePicker
            use={{
              kind,
              title: kind === "move" ? moveTitle(names) : copyTitle(names),
              chooseLabel: kind === "move" ? MOVE_HERE : COPY_HERE,
              startAt: { filesSpaceId: filesSpace.id, folderId },
              refuse: (folder) => {
                if (folder.filesSpaceId !== filesSpace.id) return undefined;
                if (entries.some((entry) => isAtOrBelow(folder.path, entry))) return INTO_ITSELF;
                if (
                  kind === "move" &&
                  entries.every((entry) => parentPathOf(entry.path) === folder.path)
                ) {
                  return ALREADY_THERE;
                }
                return undefined;
              },
              onChoose: (folder) => {
                close();
                void transfer(kind, entries, folder);
              },
            }}
            onClose={close}
          />
        );
      }
    }
  })();

  return { actions, windows };
}

/** Why a name can't be written, or undefined: empty, the name rule, or a name the folder holds. */
function nameRefusal(
  name: string,
  folderName: string,
  namesThere: readonly string[],
): string | undefined {
  if (name === "") return NAME_NEEDED;
  const problems = filesSpaceNameProblems(name);
  if (problems.length > 0) {
    return problems.map((problem) => FILES_SPACE_NAME_PROBLEM_WORDS[problem]).join(" ");
  }
  if (namesThere.some((there) => sameFilesSpaceName(there, name))) {
    return nameAlreadyInFolder(name, folderName);
  }
  return undefined;
}

/**
 * The names of a folder's entries read so far, for New folder's and Rename's check; none while the
 * folder isn't known (undefined).
 */
function useNamesIn(filesSpaceId: string, folderId: string | null | undefined): readonly string[] {
  const folder = useInfiniteQuery({
    ...filesSpaceQueries.folder(filesSpaceId, folderId ?? ROOT_FOLDER),
    enabled: false,
  });
  if (folderId === undefined) return [];
  return folder.data?.pages.flatMap((page) => page.entries.map(({ name }) => name)) ?? [];
}

function NameWindow({
  title,
  initial,
  submitLabel,
  submitIcon,
  refusal,
  onSubmit,
  onClose,
  selectBeforeExtension,
}: {
  readonly title: string;
  readonly initial: string;
  readonly submitLabel: string;
  readonly submitIcon: string;
  readonly refusal: (name: string) => string | undefined;
  /** Writes the name; answers the reason it wasn't written, or undefined once it was. */
  readonly onSubmit: (name: string) => Promise<string | undefined>;
  readonly onClose: () => void;
  readonly selectBeforeExtension: boolean;
}): ReactNode {
  const [name, setName] = useState(initial);
  const [refused, setRefused] = useState<{ readonly name: string; readonly reason: string }>();
  const [sending, setSending] = useState(false);
  const shownRefusal =
    (name === initial && initial !== "" ? undefined : refusal(name)) ??
    (refused?.name === name ? refused.reason : undefined);
  const submit = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    if (shownRefusal !== undefined || sending) return;
    setSending(true);
    const reason = await onSubmit(name);
    setSending(false);
    if (reason !== undefined) setRefused({ name, reason });
  };
  return (
    <Dialog
      size="small"
      title={title}
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          iconLeft={<Icon name={submitIcon} size={15} />}
          loading={sending}
          disabled={shownRefusal !== undefined}
          title={shownRefusal}
          onClick={() => void submit()}
        >
          {submitLabel}
        </Button>
      }
    >
      <form onSubmit={(event) => void submit(event)}>
        <Input
          label={NAME_FIELD}
          value={name}
          placeholder={NEW_FOLDER_PLACEHOLDER}
          error={name === "" && initial === "" ? undefined : shownRefusal}
          autoFocus
          onFocus={(event) => {
            if (!selectBeforeExtension) return;
            const dot = event.currentTarget.value.lastIndexOf(".");
            event.currentTarget.setSelectionRange(
              0,
              dot > 0 ? dot : event.currentTarget.value.length,
            );
          }}
          onChange={(event) => setName(event.target.value)}
        />
      </form>
    </Dialog>
  );
}

/** New folder (spec screens/files-spaces.md, "New folder"), in the folder shown. */
function NewFolderWindow({
  filesSpace,
  folder,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly folder: FolderTarget;
  readonly onClose: () => void;
}): ReactNode {
  const namesThere = useNamesIn(filesSpace.id, folder.folderId);
  const queryClient = useQueryClient();
  const showToast = useToast();
  return (
    <NameWindow
      title={newFolderTitle(folder.folderName)}
      initial=""
      submitLabel={MAKE_FOLDER}
      submitIcon="folder-plus"
      selectBeforeExtension={false}
      refusal={(name) => nameRefusal(name, folder.folderName, namesThere)}
      onClose={onClose}
      onSubmit={async (name) => {
        try {
          await makeFolder(filesSpace.id, folder.folderId, name);
        } catch (error) {
          if (writeRefusalOf(error)?.kind === "name-already-there") {
            return nameAlreadyInFolder(name, folder.folderName);
          }
          return reasonOf(error);
        }
        refreshFilesSpace(queryClient, filesSpace.id);
        showToast(folderMadeToast(name));
        onClose();
        return undefined;
      }}
    />
  );
}

/** Rename (spec screens/files-spaces.md, "Rename"): a move into its own folder under a new name. */
function RenameWindow({
  filesSpace,
  entry,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const folderName = parentNameOf(entry.path, filesSpace.name);
  // The folder it is in, by its id: read from its page, as an entry has no parent.
  const inRoot = parentPathOf(entry.path) === "";
  const entryPage = useQuery({
    ...filesSpaceQueries.entry(filesSpace.id, entry.id),
    enabled: !inRoot,
  });
  const folder = entryPage.data?.ancestors.at(-1);
  const parentId = inRoot ? null : folder && (folder.path === "" ? null : folder.id);
  // Itself left out, so a change of case is no clash.
  const namesThere = useNamesIn(filesSpace.id, parentId).filter((name) => name !== entry.name);
  return (
    <NameWindow
      title={renameTitle(entry.name)}
      initial={entry.name}
      submitLabel={RENAME}
      submitIcon="pencil"
      selectBeforeExtension={entry.kind === "file"}
      refusal={(name) => nameRefusal(name, folderName, namesThere)}
      onClose={onClose}
      onSubmit={async (name) => {
        if (name === entry.name) {
          onClose();
          return undefined;
        }
        try {
          // The folder it is in, as the move names it: read from its page, as an entry has no parent.
          const page = await queryClient.fetchQuery(
            filesSpaceQueries.entry(filesSpace.id, entry.id),
          );
          const parent = page.ancestors.at(-1);
          await moveEntry(filesSpace.id, entry.id, {
            toFolderId: parent === undefined || parent.path === "" ? null : parent.id,
            name,
            ...(entry.changeTag !== null && { changeTag: entry.changeTag }),
          });
        } catch (error) {
          if (writeRefusalOf(error)?.kind === "name-already-there") {
            return nameAlreadyInFolder(name, folderName);
          }
          return reasonOf(error);
        }
        refreshFilesSpace(queryClient, filesSpace.id);
        showToast(renamedToast(entry.name, name));
        onClose();
        return undefined;
      }}
    />
  );
}

/** Delete (spec screens/files-spaces.md, "Delete"): into the bin, saying how long it stays there. */
function DeleteWindow({
  filesSpace,
  entries,
  onDelete,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly entries: readonly FilesSpaceEntry[];
  readonly onDelete: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const { binPeriodDays } = useFilesSpaceSettings();
  const names = entries.map(({ name }) => name);
  // The places linking any of them or anything below them, each counted once.
  const linkedCounts = useQuery({
    ...filesSpaceQueries.linkedCounts(
      filesSpace.id,
      entries.map(({ id }) => id),
      { below: true },
    ),
    enabled: entries.length > 0,
  });
  const linked = linkedCounts.data?.total ?? 0;
  const kept = useToolsKeptIn(filesSpace.id, entries);
  return (
    <Dialog
      size="small"
      title={deleteTitle(names)}
      onClose={onClose}
      actions={
        <Button
          variant="danger"
          iconLeft={<Icon name="trash-2" size={15} />}
          // Held until it is known whether a tool keeps files there, as the window says so first.
          loading={kept.reading}
          onClick={onDelete}
        >
          {DELETE}
        </Button>
      }
    >
      <div className="files-space-window-words">
        {kept.toolNames.length > 0 && (
          <p className="files-space-window-note">
            <Icon name={TOOL_SHELF_ICON} size={15} />
            <span>{deleteToolFoldersWords(kept.toolNames)}</span>
          </p>
        )}
        <p>{deleteWords(names, filesSpace.name, binPeriodDays)}</p>
        <p className="files-space-window-names">{namesListed(names)}</p>
        {linked > 0 && (
          <p className="files-space-window-note">
            <Icon name="link" size={15} />
            <span>{deleteLinkedWords(linked)}</span>
          </p>
        )}
      </div>
    </Dialog>
  );
}
