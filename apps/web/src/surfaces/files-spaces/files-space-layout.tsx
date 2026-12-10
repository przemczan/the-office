import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Outlet, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import type { FilesSpace } from "@the-office/contracts";
import { Badge, Button, Icon, IconButton, SplitButton, Tabs, usePhone } from "@the-office/ui";
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { ApiError } from "../../api/api-client.ts";
import { filesSpaceQueries, rescan, ROOT_FOLDER } from "../../api/files.ts";
import { totalOf } from "../../api/pages.ts";
import { useCopyText } from "../../shell/copy-text.ts";
import { useFilesSpaceProgress } from "../../shell/files-spaces/files-space-progress-context.ts";
import { FloatingMenu } from "../../shell/floating-menu.tsx";
import { usePageHeading, type PageHeading } from "../../shell/page-heading.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { carriesFiles, pickedFiles } from "./dropped-files.ts";
import { heldLabel, useEntryActions } from "./entry-actions.tsx";
import { FilesSpaceBand, FilesSpaceLoading, NotFound, Unreadable } from "./files-space-states.tsx";
import { rememberLastOpened } from "./files-spaces-page.tsx";
import {
  BEING_COPIED_BADGE,
  BIN_TAB,
  COPY_LINK,
  DONE,
  FILES_SPACE_SELECT,
  FILES_TAB,
  folderNameShown,
  HISTORY_TAB,
  LINK_COPIED,
  linkNotCopied,
  MORE,
  NEW_FOLDER,
  OPEN_IN_SETTINGS,
  PAGE_TITLE,
  RESCAN,
  RESCANNING,
  rescannedToast,
  SELECT,
  STORAGE_KIND_WORDS,
  UNREACHABLE_BADGE,
  UPLOAD,
  UPLOAD_A_FOLDER,
  UPLOAD_FILES,
  UPLOAD_MENU,
  writesDisabledWords,
} from "./files-spaces-words.ts";
import { OpenFilesSpaceContext } from "./open-files-space.tsx";
import { PlaceSelect } from "./places.tsx";
import { SelectModeContext, useSelectMode } from "./select-mode.ts";

// A Files space open beside the Places column (spec screens/files-spaces.md, "Head"): its head, the
// tabs Files, Bin and History, its Unreachable or Being copied band, then the open tab.

type FilesSpaceTab = "files" | "bin" | "history";

function tabOf(pathname: string): FilesSpaceTab {
  if (/\/bin\/?$/.test(pathname)) return "bin";
  if (/\/history\/?$/.test(pathname)) return "history";
  return "files";
}

export function FilesSpaceLayout(): ReactNode {
  const { filesSpaceId = "" } = useParams({ strict: false });
  const filesSpace = useQuery(filesSpaceQueries.one(filesSpaceId));
  // Select mode is the phone's for one Files space: another starts without it.
  const [selectModeIn, setSelectModeIn] = useState<string | null>(null);
  const found = filesSpace.data !== undefined;
  usePageHeading(useHeading(filesSpaceId, filesSpace.data));
  useEffect(() => {
    if (found) rememberLastOpened(filesSpaceId);
  }, [found, filesSpaceId]);
  useEffect(() => refuseStrayFileDrops(), []);
  if (filesSpace.isPending) return <FilesSpaceLoading />;
  if (filesSpace.error) {
    return filesSpace.error instanceof ApiError && filesSpace.error.status === 404 ? (
      <NotFound what="files-space" />
    ) : (
      <Unreadable onTryAgain={() => void filesSpace.refetch()} error={filesSpace.error} />
    );
  }
  return (
    <OpenFilesSpaceContext value={filesSpace.data}>
      <SelectModeContext
        value={{
          on: selectModeIn === filesSpaceId,
          set: (on) => setSelectModeIn(on ? filesSpaceId : null),
        }}
      >
        <div className="files-space">
          <FilesSpaceHead filesSpace={filesSpace.data} />
          <FilesSpaceTabs filesSpace={filesSpace.data} />
          <FilesSpaceBand filesSpace={filesSpace.data} />
          <Outlet />
        </div>
      </SelectModeContext>
    </OpenFilesSpaceContext>
  );
}

/**
 * Files dropped where no drop is taken, or where writes are held, are refused: the browser would
 * open them in place of the page, stopping the uploads running. Answers the undoing.
 */
function refuseStrayFileDrops(): () => void {
  window.addEventListener("dragover", refuseFileDrop);
  window.addEventListener("drop", refuseFileDrop);
  return () => {
    window.removeEventListener("dragover", refuseFileDrop);
    window.removeEventListener("drop", refuseFileDrop);
  };
}

function refuseFileDrop(event: DragEvent): void {
  if (event.defaultPrevented || !carriesFiles(event.dataTransfer)) return;
  event.preventDefault();
  if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "none";
}

/**
 * The top bar's heading: the open Files space's name as the crumb; on a phone, a folder's or a
 * file's own name, with Back to its parent folder (spec screens/files-spaces.md, "Phone").
 */
function useHeading(filesSpaceId: string, filesSpace: FilesSpace | undefined): PageHeading {
  const phone = usePhone();
  const { folderId, fileId } = useParams({ strict: false });
  const entryId = fileId ?? folderId;
  const shown = useQuery({
    ...filesSpaceQueries.entry(filesSpaceId, entryId ?? ""),
    enabled: phone && entryId !== undefined,
  });
  const heading = { title: PAGE_TITLE, crumb: filesSpace?.name };
  if (!phone || entryId === undefined || shown.data === undefined || filesSpace === undefined) {
    return heading;
  }
  const { entry, ancestors } = shown.data;
  const parent = ancestors.at(-1);
  return {
    ...heading,
    crumb: entry.name,
    back:
      parent === undefined || parent.path === ""
        ? { label: filesSpace.name, to: "/files-spaces/$filesSpaceId", params: { filesSpaceId } }
        : {
            label: parent.name,
            to: "/files-spaces/$filesSpaceId/folders/$folderId",
            params: { filesSpaceId, folderId: parent.id },
          },
  };
}

/** The folder shown, as Upload and New folder write into it; undefined off the Files tab's folders. */
function useFolderShown(filesSpace: FilesSpace):
  | {
      readonly folderId: string | null;
      readonly folderName: string;
    }
  | undefined {
  const { folderId, fileId } = useParams({ strict: false });
  const { pathname } = useLocation();
  const onFolder = fileId === undefined && tabOf(pathname) === "files";
  const folder = useInfiniteQuery({
    ...filesSpaceQueries.folder(filesSpace.id, folderId ?? ROOT_FOLDER),
    enabled: false,
  });
  if (!onFolder) return undefined;
  if (folderId === undefined) return { folderId: null, folderName: filesSpace.name };
  const shown = folder.data?.pages[0]?.folder;
  if (shown === undefined) return undefined;
  return { folderId, folderName: folderNameShown(shown, filesSpace.name) };
}

const FOLDER_PICKER: InputHTMLAttributes<HTMLInputElement> = {
  // Not in React's types: the browser's picker of a whole folder.
  ...({ webkitdirectory: "" } as InputHTMLAttributes<HTMLInputElement>),
};

function FilesSpaceHead({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const phone = usePhone();
  const navigate = useNavigate();
  const progress = useFilesSpaceProgress();
  const showToast = useToast();
  const copyText = useCopyText();
  const queryClient = useQueryClient();
  const list = useQuery(filesSpaceQueries.list());
  const folder = useFolderShown(filesSpace);
  const { actions, windows } = useEntryActions(filesSpace, { folderId: folder?.folderId ?? null });
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const selectMode = useSelectMode();
  const held = writesDisabledWords(filesSpace);
  const rescanning = useMutation({
    mutationFn: () => rescan(filesSpace.id),
    onSuccess: (answer) => {
      queryClient.setQueryData(filesSpaceQueries.one(filesSpace.id).queryKey, answer);
      void queryClient.invalidateQueries({
        queryKey: filesSpaceQueries.folder(filesSpace.id, ROOT_FOLDER).queryKey.slice(0, 2),
      });
      showToast(rescannedToast(filesSpace.name));
    },
    onError: (error) => showToast(error.message),
  });
  const upload = (input: HTMLInputElement | null): void => {
    if (input === null || folder === undefined) return;
    const files = pickedFiles(input.files);
    input.value = "";
    if (files.length === 0) return;
    progress.upload(files, {
      filesSpaceId: filesSpace.id,
      filesSpaceName: filesSpace.name,
      folderId: folder.folderId,
      folderName: folder.folderName,
    });
  };
  const link = new URL(`/files-spaces/${encodeURIComponent(filesSpace.id)}`, window.location.origin)
    .href;
  return (
    <div className="files-space-head">
      <h2 className="files-space-name">{filesSpace.name}</h2>
      {list.data !== undefined && (
        <div className="files-space-name-select" aria-label={FILES_SPACE_SELECT}>
          <PlaceSelect filesSpaces={list.data} />
        </div>
      )}
      <Badge tone="neutral">{STORAGE_KIND_WORDS[filesSpace.storage.kind]}</Badge>
      {filesSpace.unreachable !== null && <Badge tone="danger">{UNREACHABLE_BADGE}</Badge>}
      {filesSpace.copy !== null && <Badge tone="info">{BEING_COPIED_BADGE}</Badge>}
      <div className="files-space-head-actions">
        {folder !== undefined && (
          <>
            {phone ? (
              <Button
                variant="primary"
                iconLeft={<Icon name="upload" size={15} />}
                disabled={held !== undefined}
                title={held}
                onClick={() => filesInput.current?.click()}
              >
                {UPLOAD}
              </Button>
            ) : (
              <SplitButton
                variant="primary"
                iconLeft={<Icon name="upload" size={15} />}
                disabled={held !== undefined}
                title={held}
                menuLabel={UPLOAD_MENU}
                onClick={() => filesInput.current?.click()}
                items={[
                  {
                    label: UPLOAD_FILES,
                    icon: <Icon name="upload" size={14} />,
                    disabled: held !== undefined,
                    onSelect: () => filesInput.current?.click(),
                  },
                  {
                    label: UPLOAD_A_FOLDER,
                    icon: <Icon name="folder-up" size={14} />,
                    disabled: held !== undefined,
                    onSelect: () => folderInput.current?.click(),
                  },
                ]}
              >
                {UPLOAD}
              </SplitButton>
            )}
            <Button
              variant="secondary"
              iconLeft={<Icon name="folder-plus" size={15} />}
              disabled={held !== undefined}
              title={held}
              onClick={() => actions.newFolder(folder)}
            >
              {NEW_FOLDER}
            </Button>
            {phone && (
              <Button variant="secondary" onClick={() => selectMode.set(!selectMode.on)}>
                {selectMode.on ? DONE : SELECT}
              </Button>
            )}
            <input
              ref={filesInput}
              type="file"
              multiple
              hidden
              aria-hidden
              tabIndex={-1}
              data-testid="files-space-upload-files"
              onChange={(event) => upload(event.currentTarget)}
            />
            <input
              ref={folderInput}
              type="file"
              multiple
              hidden
              aria-hidden
              tabIndex={-1}
              data-testid="files-space-upload-folder"
              {...FOLDER_PICKER}
              onChange={(event) => upload(event.currentTarget)}
            />
          </>
        )}
        <FloatingMenu
          trigger={
            <IconButton
              icon={<Icon name="ellipsis" size={16} />}
              label={MORE}
              variant="secondary"
              aria-haspopup="menu"
            />
          }
          items={[
            {
              label: heldLabel(rescanning.isPending ? RESCANNING : RESCAN, held),
              icon: <Icon name="refresh-cw" size={14} />,
              disabled: held !== undefined || rescanning.isPending,
              onSelect: () => rescanning.mutate(),
            },
            {
              label: COPY_LINK,
              icon: <Icon name="link" size={14} />,
              onSelect: () =>
                copyText(link, { copied: LINK_COPIED, notCopied: linkNotCopied(link) }),
            },
            {
              label: OPEN_IN_SETTINGS,
              icon: <Icon name="settings" size={14} />,
              onSelect: () =>
                void navigate({
                  to: "/settings/files-spaces/$filesSpaceId",
                  params: { filesSpaceId: filesSpace.id },
                }),
            },
          ]}
        />
      </div>
      {windows}
    </div>
  );
}

function FilesSpaceTabs({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const bin = useInfiniteQuery(filesSpaceQueries.bin(filesSpace.id));
  const binCount = totalOf(bin.data);
  const params = { filesSpaceId: filesSpace.id };
  return (
    <div className="files-space-tabs">
      <Tabs
        tabs={[
          { value: "files", label: FILES_TAB },
          { value: "bin", label: BIN_TAB, ...(binCount > 0 && { count: binCount }) },
          { value: "history", label: HISTORY_TAB },
        ]}
        value={tabOf(pathname)}
        onChange={(value) => {
          if (value === tabOf(pathname)) return;
          if (value === "bin") void navigate({ to: "/files-spaces/$filesSpaceId/bin", params });
          else if (value === "history") {
            void navigate({ to: "/files-spaces/$filesSpaceId/history", params, search: {} });
          } else void navigate({ to: "/files-spaces/$filesSpaceId", params });
        }}
      />
    </div>
  );
}
