import { infiniteQueryOptions, queryOptions, type QueryKey } from "@tanstack/react-query";
import {
  COPY_IN_FILES_SPACE_ACTION,
  DELETE_IN_FILES_SPACE_ACTION,
  filesSpaceBinLinkedCountsSchema,
  filesSpaceBinPageSchema,
  filesSpaceEntryPageSchema,
  filesSpaceEntryWhereaboutsSchema,
  filesSpaceFolderPageSchema,
  filesSpaceHistoryPageSchema,
  filesSpaceLinkedCountsSchema,
  filesSpaceLinkedFromSchema,
  filesSpaceLinkListSchema,
  filesSpaceListSchema,
  filesSpaceSchema,
  filesSpaceSettingsSchema,
  filesSpaceUploadSchema,
  filesSpaceWriteRefusalSchema,
  filesSpaceWrittenSchema,
  MAKE_FILES_SPACE_FOLDER_ACTION,
  MOVE_IN_FILES_SPACE_ACTION,
  RENAME_FILES_SPACE_ACTION,
  RESCAN_FILES_SPACE_ACTION,
  RESTORE_FROM_BIN_ACTION,
  SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION,
  SET_FILES_SPACE_SETTINGS_ACTION,
  SET_PROJECT_SPACE_ACTION,
  WRITE_FILES_SPACE_FILE_ACTION,
  filesSpaceSearchResultsSchema,
  type CompleteFilesSpaceUpload,
  type FilesSpace,
  type FilesSpaceAddress,
  type FilesSpaceBinItem,
  type FilesSpaceLinkState,
  type FilesSpaceOnClash,
  type FilesSpaceSettings,
  type FilesSpaceStorageChange,
  type FilesSpaceUpload,
  type FilesSpaceWebEvent,
  type FilesSpaceWritten,
  type NewFilesSpace,
  type NewFilesSpaceUpload,
  type ProjectSpaceChoice,
  type ProjectSpaceSetting,
} from "@the-office/contracts";
import {
  callOfficeAction,
  deleteFromApi,
  getFromApi,
  putBytesToApi,
  sendToApi,
  sendToApiRefusedAs,
  sendToApiWithNoAnswerRefusedAs,
} from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { pagedQueryOptions } from "./pages.ts";
import { SHELF_TOOL_FOLDER_READS } from "./shelf-tools-folder.ts";
import { ATTACHMENTS } from "./work.ts";

// The Files module's routes (spec §5.3, "The Files space's contracts"). Each kind of read has a key
// root of its own, so a folder's change reads its Files space's folders again, not every Files space.
const FILES_SPACES = ["files-spaces"] as const;
const FOLDERS = ["files-space-folders"] as const;
const ENTRIES = ["files-space-entries"] as const;
const BIN = ["files-space-bin"] as const;
const HISTORY = ["files-space-history"] as const;
const SETTINGS = ["files-space-settings"] as const;
// Where an entry is now, by its id alone: any folder's change, in any Files space, can move it.
const WHEREABOUTS = ["files-space-entry-whereabouts"] as const;

/** The folder a listing shows: `root` for the Files space's root folder, whose id the web doesn't know. */
export type FolderAddress = string;
export const ROOT_FOLDER: FolderAddress = "root";

/** The bin or the History narrowed to a folder and all below it, or to one file; neither for all. */
export type FilesSpaceNarrowing =
  | { readonly folderId: string; readonly entryId?: undefined }
  | { readonly entryId: string; readonly folderId?: undefined }
  | { readonly folderId?: undefined; readonly entryId?: undefined };

export const filesSpaceQueries = {
  list: () =>
    queryOptions({
      queryKey: [...FILES_SPACES, "list"],
      queryFn: ({ signal }) => getFromApi("/files-spaces", filesSpaceListSchema, signal),
    }),
  one: (filesSpaceId: string) =>
    queryOptions({
      queryKey: [...FILES_SPACES, filesSpaceId],
      queryFn: ({ signal }) => getFromApi(filesSpacePath(filesSpaceId), filesSpaceSchema, signal),
    }),
  /** A folder's entries, a page at a time, with the folder and its ancestors on each page. */
  folder: (filesSpaceId: string, folder: FolderAddress) =>
    infiniteQueryOptions({
      queryKey: [...FOLDERS, filesSpaceId, folder],
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam, signal }) =>
        getFromApi(
          `${filesSpacePath(filesSpaceId)}/folders/${encodeURIComponent(folder)}${afterQuery(pageParam)}`,
          filesSpaceFolderPageSchema,
          signal,
        ),
      getNextPageParam: (page) => page.next ?? undefined,
    }),
  /** A file's or folder's page, with a file's versions newest first. */
  entry: (filesSpaceId: string, entryId: string) =>
    queryOptions({
      queryKey: [...ENTRIES, filesSpaceId, entryId],
      queryFn: ({ signal }) =>
        getFromApi(entryPath(filesSpaceId, entryId), filesSpaceEntryPageSchema, signal),
    }),
  linkedFrom: (filesSpaceId: string, entryId: string) =>
    queryOptions({
      queryKey: [...ENTRIES, filesSpaceId, entryId, "linked-from"],
      queryFn: ({ signal }) =>
        getFromApi(
          `${entryPath(filesSpaceId, entryId)}/linked-from`,
          filesSpaceLinkedFromSchema,
          signal,
        ),
    }),
  /**
   * How many places link each of these entries, and any of them in all; `below` counts what is
   * below a folder among them in the total too, as Delete needs and a listing's marks don't.
   */
  linkedCounts: (
    filesSpaceId: string,
    entryIds: readonly string[],
    { below = false }: { readonly below?: boolean } = {},
  ) =>
    queryOptions({
      queryKey: [...ENTRIES, filesSpaceId, "linked-counts", entryIds.join(","), below],
      queryFn: ({ signal }) =>
        getFromApi(
          `${filesSpacePath(filesSpaceId)}/linked-counts?entries=${idList(entryIds)}${below ? "&below=true" : ""}`,
          filesSpaceLinkedCountsSchema,
          signal,
        ),
    }),
  /** Where a file or folder is now, in any Files space or bin, since a move keeps its id. */
  whereabouts: (entryId: string) =>
    queryOptions({
      queryKey: [...WHEREABOUTS, entryId],
      queryFn: ({ signal }) =>
        getFromApi(
          `/files-space-entries/${encodeURIComponent(entryId)}`,
          filesSpaceEntryWhereaboutsSchema,
          signal,
        ),
    }),
  /**
   * What a link to a file or folder shows now (spec §2.17, "What a link shows"), by its address;
   * the links read together, such as a message's chips, are asked in one call.
   */
  linkState: (filesSpaceId: string, entryId: string) =>
    queryOptions({
      queryKey: [...WHEREABOUTS, "link", filesSpaceId, entryId],
      queryFn: () => linkStateOf({ filesSpaceId, entryId }),
    }),
  /** Newest deleted first; `name` finds what holds it, any case. */
  bin: (filesSpaceId: string, narrowing: FilesSpaceNarrowing = {}, name = "") =>
    pagedQueryOptions(
      [...BIN, filesSpaceId, narrowingKey(narrowing), name.trim()],
      `${filesSpacePath(filesSpaceId)}/bin${queryOf([...narrowingParameters(narrowing), ["name", name.trim()]])}`,
      filesSpaceBinPageSchema,
    ),
  /** The places that link what these bin items keep; the whole bin's without any. */
  binLinkedCounts: (filesSpaceId: string, binItemIds?: readonly string[]) =>
    queryOptions({
      queryKey: [...BIN, filesSpaceId, "linked-counts", binItemIds?.join(",") ?? "all"],
      queryFn: ({ signal }) =>
        getFromApi(
          `${filesSpacePath(filesSpaceId)}/bin/linked-counts${binItemIds === undefined ? "" : `?binItems=${idList(binItemIds)}`}`,
          filesSpaceBinLinkedCountsSchema,
          signal,
        ),
    }),
  /** Newest first, `FILES_SPACE_HISTORY_PAGE_SIZE` a page. */
  history: (filesSpaceId: string, narrowing: FilesSpaceNarrowing = {}) =>
    pagedQueryOptions(
      [...HISTORY, filesSpaceId, narrowingKey(narrowing)],
      `${filesSpacePath(filesSpaceId)}/history${queryOf(narrowingParameters(narrowing))}`,
      filesSpaceHistoryPageSchema,
    ),
  /** Files and folders by name, best match first, in one Files space or, without one, in all. */
  search: (name: string, filesSpaceId?: string) =>
    queryOptions({
      queryKey: [...ENTRIES, "search", filesSpaceId ?? "all", name.trim()],
      queryFn: ({ signal }) =>
        getFromApi(
          `/files-space-entries/search${queryOf([
            ["q", name.trim()],
            ["filesSpaceId", filesSpaceId ?? ""],
          ])}`,
          filesSpaceSearchResultsSchema,
          signal,
        ),
      enabled: name.trim() !== "",
    }),
  /** The Upload size limit and the Bin period. */
  settings: () =>
    queryOptions({
      queryKey: SETTINGS,
      queryFn: ({ signal }) =>
        getFromApi("/settings/files-spaces", filesSpaceSettingsSchema, signal),
    }),
};

/** Where a file is read whole or by range: inline for preview, or as a download under its name. */
export function fileContentUrl(
  filesSpaceId: string,
  entryId: string,
  { download = false }: { readonly download?: boolean } = {},
): string {
  return `/api${entryPath(filesSpaceId, entryId)}/content${download ? "?download=true" : ""}`;
}

/** Where a file in the bin, such as one of a file's versions, is read as a file's content is. */
export function binItemContentUrl(filesSpaceId: string, binItemId: string): string {
  return `/api${filesSpacePath(filesSpaceId)}/bin/${encodeURIComponent(binItemId)}/content`;
}

/** Where the chosen files and folders download together as one zip. */
export function zipUrl(filesSpaceId: string, entryIds: readonly string[]): string {
  return `/api${filesSpacePath(filesSpaceId)}/zip?entries=${idList(entryIds)}`;
}

// Uploads in parts (spec §2.17, "Writing in parts"); a write refused as a name already there, a
// change since read or a full storage fails as `RefusedAs` with `filesSpaceWriteRefusalSchema`.

export function beginUpload(
  filesSpaceId: string,
  upload: NewFilesSpaceUpload,
): Promise<FilesSpaceUpload> {
  return sendToApiRefusedAs(
    "POST",
    `${filesSpacePath(filesSpaceId)}/uploads`,
    upload,
    filesSpaceUploadSchema,
    filesSpaceWriteRefusalSchema,
  );
}

/** Sends part `part` (from 1) of an upload; answers the upload as it is now. */
export function sendUploadPart(
  filesSpaceId: string,
  uploadId: string,
  part: number,
  bytes: Blob,
  signal?: AbortSignal,
): Promise<FilesSpaceUpload> {
  return putBytesToApi(
    `${uploadPath(filesSpaceId, uploadId)}/parts/${part}`,
    bytes,
    filesSpaceUploadSchema,
    filesSpaceWriteRefusalSchema,
    signal,
  );
}

/** An unfinished upload as it is, to resume after its `partsReceived`. */
export function readUpload(filesSpaceId: string, uploadId: string): Promise<FilesSpaceUpload> {
  return getFromApi(uploadPath(filesSpaceId, uploadId), filesSpaceUploadSchema);
}

export function completeUpload(
  filesSpaceId: string,
  uploadId: string,
  complete: CompleteFilesSpaceUpload = {},
): Promise<FilesSpaceWritten> {
  return sendToApiRefusedAs(
    "POST",
    `${uploadPath(filesSpaceId, uploadId)}/complete`,
    complete,
    filesSpaceWrittenSchema,
    filesSpaceWriteRefusalSchema,
  );
}

export function abortUpload(filesSpaceId: string, uploadId: string): Promise<void> {
  return deleteFromApi(uploadPath(filesSpaceId, uploadId));
}

// The Office actions of Files space › Write files.

/** A new folder in `folderId`, null for the root. */
export function makeFolder(
  filesSpaceId: string,
  folderId: string | null,
  name: string,
  onClash: Exclude<FilesSpaceOnClash, "replace"> = "ask",
): Promise<FilesSpaceWritten> {
  return callOfficeAction(
    MAKE_FILES_SPACE_FOLDER_ACTION,
    { id: filesSpaceId, folderId, name, onClash },
    filesSpaceWriteRefusalSchema,
  );
}

/**
 * Save to a Files space: a file Attachment's file into `folderId` (null for the root), under the
 * Attachment's name; a name already there is refused as `name-already-there` while `onClash` asks.
 */
export function saveAttachmentToFilesSpace(
  attachmentId: string,
  filesSpaceId: string,
  folderId: string | null,
  onClash: FilesSpaceOnClash = "ask",
): Promise<FilesSpaceWritten> {
  return callOfficeAction(
    SAVE_ATTACHMENT_TO_FILES_SPACE_ACTION,
    { attachmentId, id: filesSpaceId, folderId, onClash },
    filesSpaceWriteRefusalSchema,
  );
}

/** What a move or a copy takes: where it goes, under what name, and what a clash does. */
export interface Transfer {
  readonly toFolderId: string | null;
  readonly toFilesSpaceId?: string;
  readonly name?: string;
  readonly onClash?: FilesSpaceOnClash;
  readonly transferId?: string;
  readonly changeTag?: string;
}

/** A move, or a rename when only `name` changes. */
export function moveEntry(
  filesSpaceId: string,
  entryId: string,
  transfer: Transfer,
): Promise<FilesSpaceWritten> {
  return callOfficeAction(
    MOVE_IN_FILES_SPACE_ACTION,
    { id: filesSpaceId, entryId, ...transfer },
    filesSpaceWriteRefusalSchema,
  );
}

export function copyEntry(
  filesSpaceId: string,
  entryId: string,
  transfer: Omit<Transfer, "changeTag">,
): Promise<FilesSpaceWritten> {
  return callOfficeAction(
    COPY_IN_FILES_SPACE_ACTION,
    { id: filesSpaceId, entryId, ...transfer },
    filesSpaceWriteRefusalSchema,
  );
}

/** Into the bin; answers what is in the bin, whose id Undo restores. */
export function deleteEntry(
  filesSpaceId: string,
  entryId: string,
  changeTag?: string,
): Promise<FilesSpaceBinItem> {
  return callOfficeAction(
    DELETE_IN_FILES_SPACE_ACTION,
    { id: filesSpaceId, entryId, ...(changeTag !== undefined && { changeTag }) },
    filesSpaceWriteRefusalSchema,
  );
}

/** Back where it was; a version over its file with `onClash` replace and the file's change tag. */
export function restoreFromBin(
  filesSpaceId: string,
  binItemId: string,
  { onClash = "ask", changeTag }: { onClash?: FilesSpaceOnClash; changeTag?: string } = {},
): Promise<FilesSpaceWritten> {
  return callOfficeAction(
    RESTORE_FROM_BIN_ACTION,
    { id: filesSpaceId, binItemId, onClash, ...(changeTag !== undefined && { changeTag }) },
    filesSpaceWriteRefusalSchema,
  );
}

/**
 * A text file written whole (spec §2.17, "Editing a text file"): over the file with the change tag
 * it was read with, so a change since is refused (`changed-since-read`), its earlier copy going to
 * the bin as a version.
 */
export function writeFile(
  filesSpaceId: string,
  file: {
    readonly folderId: string | null;
    readonly name: string;
    readonly content: string;
    readonly changeTag: string;
  },
): Promise<FilesSpaceWritten> {
  return callOfficeAction(
    WRITE_FILES_SPACE_FILE_ACTION,
    {
      id: filesSpaceId,
      folderId: file.folderId,
      name: file.name,
      content: file.content,
      changeTag: file.changeTag,
      onClash: "ask",
    },
    filesSpaceWriteRefusalSchema,
  );
}

/** Deletes chosen items of the bin for good: the users' alone. */
export function deleteForGood(filesSpaceId: string, binItemIds: readonly string[]): Promise<void> {
  return sendToApiWithNoAnswerRefusedAs(
    "POST",
    `${filesSpacePath(filesSpaceId)}/bin/deletions`,
    { binItemIds: [...binItemIds] },
    filesSpaceWriteRefusalSchema,
  );
}

/** Deletes everything in the bin for good: the users' alone. */
export function emptyBin(filesSpaceId: string): Promise<void> {
  return deleteFromApi(`${filesSpacePath(filesSpaceId)}/bin`);
}

export function rescan(filesSpaceId: string): Promise<FilesSpace> {
  return callOfficeAction(RESCAN_FILES_SPACE_ACTION, { id: filesSpaceId });
}

/** Try again on an Unreachable Files space: the connection check, answering it reachable again. */
export function tryConnectionAgain(filesSpaceId: string): Promise<FilesSpace> {
  return sendToApi(
    "POST",
    `${filesSpacePath(filesSpaceId)}/connection-check`,
    {},
    filesSpaceSchema,
  );
}

/**
 * Adds a Files space, the users' alone: the service runs the connection check first and refuses
 * with the storage's error, credentials hidden.
 */
export function addFilesSpace(given: NewFilesSpace): Promise<FilesSpace> {
  return sendToApi("POST", "/files-spaces", given, filesSpaceSchema);
}

export function renameFilesSpace(filesSpaceId: string, name: string): Promise<FilesSpace> {
  return callOfficeAction(RENAME_FILES_SPACE_ACTION, { id: filesSpaceId, name });
}

/**
 * Changes a Files space's storage, the users' alone: its credentials and sign-in settings, or its
 * place or root folder with `files` saying what happens to its files; checked first.
 */
export function changeFilesSpaceStorage(
  filesSpaceId: string,
  change: FilesSpaceStorageChange,
): Promise<FilesSpace> {
  return sendToApi("PUT", `${filesSpacePath(filesSpaceId)}/storage`, change, filesSpaceSchema);
}

/** Cancel on a running copy: answers the Files space once the copy has ended, on its old place. */
export function cancelFilesSpaceCopy(filesSpaceId: string): Promise<FilesSpace> {
  return sendToApi("POST", `${filesSpacePath(filesSpaceId)}/copy/cancel`, {}, filesSpaceSchema);
}

/** Removes a Files space, the users' alone: The Office forgets it; its files stay in the storage. */
export function removeFilesSpace(filesSpaceId: string): Promise<void> {
  return deleteFromApi(filesSpacePath(filesSpaceId));
}

/** Office limits' Upload size limit and Bin period. */
export function setFilesSpaceSettings(settings: FilesSpaceSettings): Promise<FilesSpaceSettings> {
  return callOfficeAction(SET_FILES_SPACE_SETTINGS_ACTION, settings);
}

/** Sets a Project's Project space, or unsets it with null. */
export function setProjectSpace(
  projectId: string,
  projectSpace: ProjectSpaceChoice | null,
): Promise<ProjectSpaceSetting> {
  return callOfficeAction(SET_PROJECT_SPACE_ACTION, { projectId, projectSpace });
}

/**
 * A Files space's change reads it and the list again, and its folders, pages, bin and History, as
 * a Rescan or its being reachable again reach the web only so; a folder's change reads its Files
 * space's folders, pages, bin and History again, since one write can touch each. Both read the
 * Attachment lists again too: a link's file renamed, moved or binned fires no Attachment event; and
 * the tools' folders, as a user may rename, move or delete one. A
 * move's or copy's progress is heard by the progress panel (`useOfficeEvent`), and reads nothing again.
 */
export const filesSpaceEventInvalidations: Readonly<
  Record<FilesSpaceWebEvent["type"], EventInvalidations[string]>
> = {
  "files-space.changed": (event) => [
    FILES_SPACES,
    WHEREABOUTS,
    ATTACHMENTS,
    ...SHELF_TOOL_FOLDER_READS,
    ...readsOfFilesSpace(event),
  ],
  "files-space-folder.changed": (event) => [
    WHEREABOUTS,
    ATTACHMENTS,
    ...SHELF_TOOL_FOLDER_READS,
    ...readsOfFilesSpace(event),
  ],
  "files-space-transfer.progress": () => [],
  "files-space-settings.changed": () => [SETTINGS],
};

/** The event's Files space's folders, pages, bin and History; every Files space's without its id. */
function readsOfFilesSpace(event: Parameters<EventInvalidations[string]>[0]): readonly QueryKey[] {
  const filesSpaceId = "filesSpaceId" in event ? String(event.filesSpaceId) : undefined;
  if (filesSpaceId === undefined) return [FOLDERS, ENTRIES, BIN, HISTORY];
  return [
    [...FOLDERS, filesSpaceId],
    [...ENTRIES, filesSpaceId],
    [...BIN, filesSpaceId],
    [...HISTORY, filesSpaceId],
  ];
}

function filesSpacePath(filesSpaceId: string): `/${string}` {
  return `/files-spaces/${encodeURIComponent(filesSpaceId)}`;
}

/** The most links one call asks for, which keeps its address short. */
const LINKS_A_CALL = 40;

interface WaitingLink {
  readonly address: FilesSpaceAddress;
  readonly resolve: (link: FilesSpaceLinkState) => void;
  readonly reject: (error: unknown) => void;
}

let waitingLinks: WaitingLink[] = [];

/** Waits for the links asked for in the same turn, then reads them together. */
function linkStateOf(address: FilesSpaceAddress): Promise<FilesSpaceLinkState> {
  return new Promise((resolve, reject) => {
    if (waitingLinks.length === 0) queueMicrotask(readWaitingLinks);
    waitingLinks.push({ address, resolve, reject });
  });
}

function readWaitingLinks(): void {
  const asked = waitingLinks;
  waitingLinks = [];
  for (let from = 0; from < asked.length; from += LINKS_A_CALL) {
    const call = asked.slice(from, from + LINKS_A_CALL);
    const ids = call.map(({ address }) => `${address.filesSpaceId}:${address.entryId}`);
    getFromApi(`/files-space-entries?ids=${idList(ids)}`, filesSpaceLinkListSchema).then(
      (links) =>
        call.forEach(({ resolve, reject }, at) => {
          const answered = links[at];
          if (answered) resolve(answered.link);
          else reject(new Error("The service answered fewer links than asked."));
        }),
      (error: unknown) => call.forEach(({ reject }) => reject(error)),
    );
  }
}

function entryPath(filesSpaceId: string, entryId: string): `/${string}` {
  return `${filesSpacePath(filesSpaceId)}/entries/${encodeURIComponent(entryId)}`;
}

function uploadPath(filesSpaceId: string, uploadId: string): `/${string}` {
  return `${filesSpacePath(filesSpaceId)}/uploads/${encodeURIComponent(uploadId)}`;
}

function afterQuery(after: string | undefined): string {
  return after === undefined ? "" : `?after=${encodeURIComponent(after)}`;
}

function narrowingKey(narrowing: FilesSpaceNarrowing): string {
  if (narrowing.folderId !== undefined) return `folder:${narrowing.folderId}`;
  if (narrowing.entryId !== undefined) return `file:${narrowing.entryId}`;
  return "all";
}

function narrowingParameters(narrowing: FilesSpaceNarrowing): [string, string][] {
  if (narrowing.folderId !== undefined) return [["folderId", narrowing.folderId]];
  if (narrowing.entryId !== undefined) return [["entryId", narrowing.entryId]];
  return [];
}

/** A query of the parameters given a value; none when none is. */
function queryOf(parameters: readonly [string, string][]): string {
  const given = parameters.filter(([, value]) => value !== "");
  if (given.length === 0) return "";
  return `?${new URLSearchParams(given).toString()}`;
}

function idList(ids: readonly string[]): string {
  return ids.map(encodeURIComponent).join(",");
}
