import {
  FILES_SPACE_HTML_MEDIA_TYPE,
  FILES_SPACE_PICTURE_MEDIA_TYPES,
  type FilesSpaceChange,
  type FilesSpaceEntry,
  type FilesSpaceStorageKind,
} from "@the-office/contracts";
import { dayAndClockOf, sameDay } from "../time.ts";

// The Files space's words the shell draws (spec screens/files-spaces.md): sizes, kinds, a name
// already there and the progress panel, which uploads, moves, copies and the Files space picker
// show over every page. The Files spaces page's own words are in
// `surfaces/files-spaces/files-spaces-words.ts`.

const KB = 1000;
const MB = 1000 * KB;
const GB = 1000 * MB;

/** "2.4 MB", "820 KB", "12 bytes", as sizes show them. */
export function sizeWords(bytes: number): string {
  if (bytes >= GB) return `${trimmed(bytes / GB)} GB`;
  if (bytes >= MB) return `${trimmed(bytes / MB)} MB`;
  if (bytes >= KB) return `${Math.round(bytes / KB)} KB`;
  return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
}

function trimmed(amount: number): string {
  return amount.toFixed(1).replace(/\.0$/, "");
}

// Kinds, sizes and times, as the listing and the picker show them.

/** Each storage kind's icon in the Places column and the select. */
export const STORAGE_KIND_ICONS: Readonly<Record<FilesSpaceStorageKind, string>> = {
  "local-disk": "hard-drive",
  "s3-compatible": "cloud",
  smb: "server",
};

/** The kinds a file or folder shows as, by its icon and the Details' Kind. */
export type EntryKindShown = "folder" | "text" | "picture" | "html" | "pdf" | "archive" | "file";

export const ENTRY_KIND_ICONS: Readonly<Record<EntryKindShown, string>> = {
  folder: "folder",
  text: "file-text",
  picture: "file-image",
  html: "file-code",
  pdf: "file-type",
  archive: "file-archive",
  file: "file",
};

const ARCHIVE_TYPES = new Set([
  "application/zip",
  "application/x-zip-compressed",
  "application/gzip",
  "application/x-gzip",
  "application/x-tar",
  "application/x-7z-compressed",
  "application/x-bzip2",
  "application/x-xz",
  "application/vnd.rar",
]);

/** What kind a file or folder shows as, from its media type and whether it is text. */
export function entryKindShown(
  entry: Pick<FilesSpaceEntry, "kind" | "mediaType" | "text">,
): EntryKindShown {
  if (entry.kind === "folder") return "folder";
  const mediaType = entry.mediaType ?? "";
  if (mediaType === FILES_SPACE_HTML_MEDIA_TYPE) return "html";
  // Only the pictures the content route serves as themselves open in the viewer, so an SVG isn't one.
  if (FILES_SPACE_PICTURE_MEDIA_TYPES.has(mediaType)) return "picture";
  if (mediaType === "application/pdf") return "pdf";
  if (ARCHIVE_TYPES.has(mediaType)) return "archive";
  if (entry.text === true) return "text";
  return "file";
}

/** "12 items", the Size column's for a folder. */
export function itemCountWords(count: number): string {
  return `${count.toLocaleString("en")} ${count === 1 ? "item" : "items"}`;
}

/** The Size column: a file's size, a folder's number of items. */
export function entrySizeWords(
  entry: Pick<FilesSpaceEntry, "kind" | "size" | "itemCount">,
): string {
  return entry.kind === "folder" ? itemCountWords(entry.itemCount ?? 0) : sizeWords(entry.size);
}

/** "18 min ago" within the day, "3 Dec, 10:05" before; "—" when the storage keeps no time. */
export function modifiedWords(modifiedAt: string | null, now: Date = new Date()): string {
  if (modifiedAt === null) return "—";
  if (!sameDay(modifiedAt, now)) return dayAndClockOf(modifiedAt, now);
  const minutes = Math.floor((now.getTime() - new Date(modifiedAt).getTime()) / 60_000);
  if (minutes < 1) return "<1 min ago";
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

// A name already there (spec screens/files-spaces.md, "A name already there").

export type ClashWrite = "upload" | "move" | "copy" | "restore" | "save";
export type ClashChoice = "keep-both" | "replace" | "skip";

export function clashTitle(name: string, folderName: string): string {
  return `${name} is already in ${folderName}`;
}

export const KEEP_BOTH = "Keep both";
export const REPLACE = "Replace";
export const SKIP = "Skip";
export const CONTINUE = "Continue";
export const CLOSE = "Close";
export const CLASH_CHOICES = "What to do";

export function keepBothWords(keptName: string): string {
  return `The new one is named ${keptName}.`;
}

export const REPLACE_WORDS = "The one there goes to the bin.";

const SKIPPED_VERB: Readonly<Record<ClashWrite, string>> = {
  upload: "uploaded",
  move: "moved",
  copy: "copied",
  restore: "restored",
  save: "saved",
};

export function skipWords(write: ClashWrite): string {
  return `This one isn't ${SKIPPED_VERB[write]}.`;
}

export function forTheRestWords(moreCount: number): string {
  return `Do this for the rest (${moreCount} more)`;
}

/**
 * "notes (2).md": the name Keep both gives the first time, as the service's `keepBothName` does; a
 * folder's name takes the number at its end ("v1.2 (2)"), as it has no extension.
 */
export function keepBothName(name: string, entryKind: "file" | "folder" = "file"): string {
  const dot = name.lastIndexOf(".");
  if (entryKind === "folder" || dot <= 0) return `${name} (2)`;
  return `${name.slice(0, dot)} (2)${name.slice(dot)}`;
}

// The progress panel (spec screens/files-spaces.md, "Progress panel").

export const PROGRESS_PANEL = "Files space progress";
export const FOLD = "Fold";
export const UNFOLD = "Unfold";
export const WAITING = "Waiting";
export const CONNECTION_LOST = "Connection lost. It goes on by itself once back.";
export const UPLOADED = "Uploaded";
export const MOVED = "Moved";
export const COPIED = "Copied";
export const SKIPPED = "Skipped";
export const TRY_AGAIN = "Try again";

export type ProgressKind = "upload" | "move" | "copy";

/** "Uploading 3 of 7 files", "Moving 120 of 340 files", "Copying 2 folders". */
export function progressHead(kind: ProgressKind, done: number, total: number): string {
  const verb = { upload: "Uploading", move: "Moving", copy: "Copying" }[kind];
  return `${verb} ${done} of ${total} ${total === 1 ? "file" : "files"}`;
}

/** "Copying 2 folders", a copy or move counted by what was chosen before its files are known. */
export function progressHeadOfFolders(kind: ProgressKind, folders: number): string {
  const verb = { upload: "Uploading", move: "Moving", copy: "Copying" }[kind];
  return `${verb} ${folders} ${folders === 1 ? "folder" : "folders"}`;
}

/** The phone's strip: "Uploading 3 of 7 · 42%". */
export function progressStrip(
  kind: ProgressKind,
  done: number,
  total: number,
  share: number,
): string {
  const verb = { upload: "Uploading", move: "Moving", copy: "Copying" }[kind];
  return `${verb} ${done} of ${total} · ${percentWords(share)}`;
}

/** "42%", a share from 0 to 1. */
export function percentWords(share: number): string {
  return `${Math.floor(Math.min(1, Math.max(0, share)) * 100)}%`;
}

export function toFolderWords(folderName: string): string {
  return `to ${folderName}`;
}

/** "12.4 MB of 48 MB". */
export function bytesOfWords(done: number, total: number): string {
  return `${sizeWords(done)} of ${sizeWords(total)}`;
}

export function cancelLabel(name: string): string {
  return `Cancel ${name}`;
}

export function tryAgainLabel(name: string): string {
  return `Try again ${name}`;
}

export function notUploaded(reason: string): string {
  return `Not uploaded: ${reason}`;
}

/** The size-limit refusal's reason, before anything is sent. */
export function overSizeLimit(uploadSizeLimit: number): string {
  return `over ${sizeWords(uploadSizeLimit)}, the upload size limit.`;
}

/** The name-rule refusal's reason, naming the rule. */
export function breaksNameRule(rule: string): string {
  return `its name breaks the name rule. ${rule}`;
}

export function filesSpaceFull(filesSpaceName: string): string {
  return `${filesSpaceName} is full.`;
}

/** An upload whose Complete was sent but whose answer was lost, and that isn't found under its name. */
export function answerLost(folderName: string): string {
  return `the connection was lost as it finished. Look in ${folderName} before uploading it again.`;
}

/** The phone's Sheet of the rows: "Uploading 3 of 7 files · 42%". */
export function progressSheetTitle(head: string, share: number): string {
  return `${head} · ${percentWords(share)}`;
}

// Changes, as the Files spaces page's History and the work's History word them.

export const CHANGE_ICONS: Readonly<Record<FilesSpaceChange, string>> = {
  upload: "upload",
  write: "pencil",
  "new-folder": "folder-plus",
  move: "folder-input",
  rename: "pencil-line",
  copy: "copy",
  delete: "trash-2",
  restore: "undo-2",
  "delete-for-good": "trash",
  "bin-emptied": "trash",
  "storage-changed": "hard-drive",
};

/** What a change did, before its file or folder's name: "uploaded", "moved". */
export const CHANGE_VERBS: Readonly<Record<FilesSpaceChange, string>> = {
  upload: "uploaded",
  write: "wrote",
  "new-folder": "made the folder",
  move: "moved",
  rename: "renamed",
  copy: "copied",
  delete: "deleted",
  restore: "restored",
  "delete-for-good": "deleted for good",
  "bin-emptied": "emptied the bin",
  "storage-changed": "changed the storage",
};
