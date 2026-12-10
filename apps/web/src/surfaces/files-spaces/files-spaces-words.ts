import {
  FILES_SPACE_HTML_MEDIA_TYPE,
  FILES_SPACE_NAME_PROBLEM_WORDS,
  FILES_SPACE_PICTURE_MEDIA_TYPES,
  type FilesSpace,
  type FilesSpaceBinReason,
  type FilesSpaceChange,
  type FilesSpaceEntry,
  type FilesSpaceLinkPlace,
  type FilesSpaceNameProblem,
  type FilesSpaceStorageKind,
} from "@the-office/contracts";
import { sizeWords } from "../../shell/files-spaces/files-space-words.ts";
import { dayAndClockOf, dayOf, sameDay } from "../../shell/time.ts";

// Every word the Files spaces page shows (spec screens/files-spaces.md). Sizes, a name already there
// and the progress panel's are the shell's (`shell/files-spaces/files-space-words.ts`), as uploads
// and their progress panel go on over every page.

export const PAGE_TITLE = "Files spaces";
export const PLACES_NAV = "Places";
export const FILES_SPACES_GROUP = "Files spaces";
export const PROJECT_SPACES_GROUP = "Project spaces";
export const NO_PROJECT_SPACE = "No Project space yet. Set one on a Project's page.";
export const OPEN_IN_SETTINGS = "Open in Settings";

export const STORAGE_KIND_WORDS: Readonly<Record<FilesSpaceStorageKind, string>> = {
  "local-disk": "Local disk",
  "s3-compatible": "S3-compatible",
  smb: "SMB",
};

/** Each storage kind's icon in the Places column and the select. */
export const STORAGE_KIND_ICONS: Readonly<Record<FilesSpaceStorageKind, string>> = {
  "local-disk": "hard-drive",
  "s3-compatible": "cloud",
  smb: "server",
};

/** "Specs › Archive", the Places column's line under a Project space. */
export function projectSpaceWhere(filesSpaceName: string, folderPath: string): string {
  return folderPath === ""
    ? filesSpaceName
    : `${filesSpaceName} › ${folderPath.replaceAll("/", " › ")}`;
}

// The head and its tabs.

export const UNREACHABLE_BADGE = "Unreachable";
export const BEING_COPIED_BADGE = "Being copied";
export const UPLOAD = "Upload";
export const UPLOAD_FILES = "Upload files";
export const UPLOAD_A_FOLDER = "Upload a folder";
export const UPLOAD_MENU = "More ways to upload";
export const NEW_FOLDER = "New folder";
export const MORE = "More";
export const RESCAN = "Rescan";
export const RESCANNING = "Rescanning…";
export const COPY_LINK = "Copy link";
export const LINK_COPIED = "Link copied";
export const SELECT = "Select";
export const DONE = "Done";
export const FILES_TAB = "Files";
export const BIN_TAB = "Bin";
export const HISTORY_TAB = "History";
export const FILES_SPACE_SELECT = "Files space";

export function rescannedToast(filesSpaceName: string): string {
  return `${filesSpaceName} rescanned`;
}

/** Why Upload, New folder and Rescan are disabled, or undefined while they aren't. */
export function writesDisabledWords(
  filesSpace: Pick<FilesSpace, "name" | "unreachable" | "copy">,
): string | undefined {
  if (filesSpace.unreachable !== null) return unreachableActionWords(filesSpace.name);
  if (filesSpace.copy !== null) return readOnlyWords(filesSpace.name);
  return undefined;
}

export function unreachableActionWords(filesSpaceName: string): string {
  return `${filesSpaceName} is unreachable. Try again once it answers.`;
}

export function readOnlyWords(filesSpaceName: string): string {
  return `${filesSpaceName} is read-only while it is copied.`;
}

// The folder bar.

export const PATH_CRUMB = "Folder path";
export const FOLDED_PARTS = "…";
export const FOLDED_PARTS_LABEL = "Folders between";
export const PROJECT_SPACE_OF = "Project space of";

// The listing.

export const NAME_COLUMN = "Name";
export const SIZE_COLUMN = "Size";
export const MODIFIED_COLUMN = "Modified";
export const SELECT_ALL = "Select every row";
export const EMPTY_FOLDER = "This folder is empty. Drop files here, or use Upload.";

export function selectRowLabel(name: string): string {
  return `Select ${name}`;
}

export function rowMoreLabel(name: string): string {
  return `More for ${name}`;
}

export function sortLabel(column: string, direction: "ascending" | "descending"): string {
  return `Sort by ${column}, ${direction === "ascending" ? "A to Z" : "Z to A"}`;
}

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

export const ENTRY_KIND_WORDS: Readonly<Record<EntryKindShown, string>> = {
  folder: "Folder",
  text: "Text file",
  picture: "Picture",
  html: "HTML file",
  pdf: "PDF",
  archive: "Archive",
  file: "File",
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

/** Whether a file opens in the app (a picture, a text file, an HTML file), or only downloads. */
export function opensInTheApp(kind: EntryKindShown): boolean {
  return kind === "picture" || kind === "text" || kind === "html";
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

/** The full time, the Modified column's tooltip. */
export function fullTimeWords(isoTime: string): string {
  return new Date(isoTime).toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" });
}

// Marks.

export function projectSpaceMarkWords(projectName: string): string {
  return `Project space of ${projectName}`;
}

export function linkedMarkLabel(count: number): string {
  return `${count} ${count === 1 ? "place links" : "places link"} it`;
}

/** The warning's tooltip on a name that breaks the rule, naming each way it does. */
export function nameRuleWarning(problems: readonly FilesSpaceNameProblem[]): string {
  const rule = problems.map((problem) => FILES_SPACE_NAME_PROBLEM_WORDS[problem]).join(" ");
  return `This name breaks the name rule: ${rule} Rename it before moving or copying it.`;
}

export const RENAME_FIRST = "Rename it first: its name breaks the name rule.";

export function renameFirstNamed(name: string): string {
  return `Rename ${name} first: its name breaks the name rule.`;
}

// A row's More, the file page's More and the selection bar.

export const OPEN = "Open";
export const DOWNLOAD = "Download";
export const DOWNLOAD_AS_ZIP = "Download as zip";
export const RENAME = "Rename";
export const MOVE_TO = "Move to…";
export const COPY_TO = "Copy to…";
export const DELETE = "Delete";
export const CLEAR = "Clear";
export const MORE_ACTIONS = "More actions";

export function selectedWords(count: number): string {
  return `${count} selected`;
}

export const LISTING_LABEL = "Files and folders";
export const SELECTION_BAR = "Selection";

export function linkNotCopied(url: string): string {
  return `The link couldn't be copied: ${url}`;
}

export function notDeletedToast(name: string, reason: string): string {
  return `${name} wasn't deleted: ${reason}`;
}

export function notRestoredToast(name: string, reason: string): string {
  return `${name} wasn't restored: ${reason}`;
}

// Dragging.

export function dropToUpload(folderName: string): string {
  return `Drop to upload to ${folderName}`;
}

/** A dropped folder whose files the browser couldn't read, so nothing of the drop uploads. */
export function droppedNotReadToast(reason: string): string {
  return `Not uploaded: what was dropped can't be read. ${reason}`;
}

/** A folder's name as words show it: the Files space's name for its root. */
export function folderNameShown(
  folder: Pick<FilesSpaceEntry, "name" | "path">,
  filesSpaceName: string,
): string {
  return folder.path === "" ? filesSpaceName : folder.name;
}

// New folder and Rename.

export const NAME_FIELD = "Name";
export const NEW_FOLDER_PLACEHOLDER = "New folder";
export const MAKE_FOLDER = "Make folder";
export const CLOSE = "Close";

export function newFolderTitle(folderName: string): string {
  return `New folder in ${folderName}`;
}

export function renameTitle(name: string): string {
  return `Rename ${name}`;
}

export function nameAlreadyInFolder(name: string, folderName: string): string {
  return `${name} is already in ${folderName}.`;
}

export const NAME_NEEDED = "A name can't be empty.";

export function renamedToast(from: string, to: string): string {
  return `${from} renamed to ${to}`;
}

export function folderMadeToast(name: string): string {
  return `${name} made`;
}

// Delete.

export function deleteTitle(names: readonly string[]): string {
  return names.length === 1 ? `Delete ${names[0]}?` : `Delete ${names.length} items?`;
}

export function deleteWords(
  names: readonly string[],
  filesSpaceName: string,
  binPeriodDays: number,
): string {
  const goes = names.length === 1 ? "It goes" : "They go";
  return `${goes} to the bin of ${filesSpaceName}, where ${names.length === 1 ? "it" : "they"} can be restored for ${binPeriodWords(binPeriodDays)}.`;
}

/** Up to four names, then "and <n> more". */
export function namesListed(names: readonly string[]): string {
  if (names.length <= 4) return names.join(", ");
  return `${names.slice(0, 4).join(", ")} and ${names.length - 4} more`;
}

export function deleteLinkedWords(placeCount: number): string {
  return `${placeCount} ${placeCount === 1 ? "place links" : "places link"} it. Their links show In the bin until it is restored.`;
}

export function movedToBinToast(names: readonly string[]): string {
  return names.length === 1
    ? `${names[0]} moved to the bin`
    : `${names.length} items moved to the bin`;
}

export const UNDO = "Undo";

export function binPeriodWords(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

// Move to… and Copy to… (the picker core).

export function moveTitle(names: readonly string[]): string {
  return names.length === 1 ? `Move ${names[0]} to…` : `Move ${names.length} items to…`;
}

export function copyTitle(names: readonly string[]): string {
  return names.length === 1 ? `Copy ${names[0]} to…` : `Copy ${names.length} items to…`;
}

export const MOVE_HERE = "Move here";
export const COPY_HERE = "Copy here";

export function movedToast(count: number, folderName: string): string {
  return `${count === 1 ? "1 item" : `${count} items`} moved to ${folderName}`;
}

export function copiedToast(count: number, folderName: string): string {
  return `${count === 1 ? "1 item" : `${count} items`} copied to ${folderName}`;
}

export const INTO_ITSELF = "A folder can't go into itself.";
export const ALREADY_THERE = "It is already in this folder.";

// A file's page.

export function fileLine(kind: string, size: string, modified: string): string {
  return `${kind} · ${size} · modified ${modified}`;
}

export const PREVIEW = "Preview";
export const DETAILS = "Details";
export const OPEN_TO_READ_ALL = "Open to read it all";
export const HTML_PREVIEW_WORDS = "Opens in the sandboxed preview.";
export const NO_PREVIEW = "No preview for this kind of file. Download it to open it.";
export const DETAILS_FILES_SPACE = "Files space";
export const DETAILS_PATH = "Path";
export const DETAILS_KIND = "Kind";
export const DETAILS_SIZE = "Size";
export const DETAILS_MODIFIED = "Modified";
export const DETAILS_PROJECT_SPACE = "Project space";
export const COPY = "Copy";
export const PATH_COPIED = "Path copied";
/** The Preview's first lines of a text file. */
export const PREVIEW_LINES = 40;

export function linkedFromHead(count: number): string {
  return `Linked from · ${count}`;
}

export const LINKED_FROM_EMPTY =
  "Nothing links it yet. Attach it to a Task, an Initiative or an Idea, or mention it in a message.";

export const LINK_PLACE_AS: Readonly<Record<FilesSpaceLinkPlace["as"], string>> = {
  attachment: "Attachment",
  mention: "Mention",
};

export const LINK_PLACE_ICONS: Readonly<Record<FilesSpaceLinkPlace["kind"], string>> = {
  task: "square-check-big",
  initiative: "flag",
  idea: "lightbulb",
  thread: "message-square",
};

/** A place as its link names it: "A message in <Thread>" for a Thread. */
export function linkPlaceTitle(place: Pick<FilesSpaceLinkPlace, "kind" | "title">): string {
  return place.kind === "thread" ? `A message in ${place.title}` : place.title;
}

export function versionsHead(count: number): string {
  return `Versions · ${count}`;
}

export function versionReplaced(replacedAt: string, by: string, now: Date = new Date()): string {
  return `Replaced ${dayAndClockOf(replacedAt, now)} by ${by}`;
}

export function inBinUntil(deleteForGoodAt: string, now: Date = new Date()): string {
  return `In the bin until ${dayOf(deleteForGoodAt, now)}`;
}

export const RESTORE_THIS_VERSION = "Restore this version";
export const RESTORE_VERSION_TITLE = "Restore this version?";
export const RESTORE = "Restore";

export function restoreVersionWords(replacedAt: string, now: Date = new Date()): string {
  return `The version of ${dayAndClockOf(replacedAt, now)} replaces the file. The current file goes to the bin as a version.`;
}

export function versionRestoredToast(name: string): string {
  return `${name} restored to an earlier version`;
}

/** A version's Open, named by the version it opens. */
export function openVersionLabel(replacedAt: string, now: Date = new Date()): string {
  return `Open the version of ${dayAndClockOf(replacedAt, now)}`;
}

/** A version's Download, for a kind that only downloads. */
export function downloadVersionLabel(replacedAt: string, now: Date = new Date()): string {
  return `Download the version of ${dayAndClockOf(replacedAt, now)}`;
}

/** The window a version opens in: "logo.png · version of 8 Dec, 11:00". */
export function versionWindowTitle(
  name: string,
  replacedAt: string,
  now: Date = new Date(),
): string {
  return `${name} · version of ${dayAndClockOf(replacedAt, now)}`;
}

/** Who linked a place and when, under its link: "Linked 3 Dec, 10:05 by the user Ann Lee". */
export function linkedByWords(by: string, at: string, now: Date = new Date()): string {
  return `Linked ${dayAndClockOf(at, now)} by ${by}`;
}

export function noVersionWords(binPeriodDays: number): string {
  return `No earlier version. A write or a Replace over this file keeps the one it replaces here for ${binPeriodWords(binPeriodDays)}.`;
}

export const ALL_OF_ITS_HISTORY = "All of its History";

// The Bin tab.

export function binHeadWords(binPeriodDays: number): string {
  return `Deleted files and folders stay here for ${binPeriodWords(binPeriodDays)}, then are deleted for good.`;
}

export const FIND_IN_BIN = "Find in the bin";
export const EMPTY_THE_BIN = "Empty the bin";
export const DELETE_FOR_GOOD = "Delete for good";
export const WHERE_IT_WAS_COLUMN = "Where it was";
export const WHY_COLUMN = "Why";
export const BY_COLUMN = "By";
export const WHEN_COLUMN = "When";
export const DELETED_FOR_GOOD_COLUMN = "Deleted for good";

export const BIN_REASON_WORDS: Readonly<Record<FilesSpaceBinReason, string>> = {
  deleted: "Deleted",
  replaced: "Replaced",
};

export function binEmptyWords(filesSpaceName: string, binPeriodDays: number): string {
  return `The bin is empty. What is deleted in ${filesSpaceName} waits here for ${binPeriodWords(binPeriodDays)}.`;
}

export function restoredToast(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"} restored`;
}

export const SHOW_THEM = "Show them";

export function deleteForGoodTitle(count: number): string {
  return `Delete ${count} ${count === 1 ? "item" : "items"} for good?`;
}

export const DELETE_FOR_GOOD_WORDS = "They can't be restored.";

export function emptyBinTitle(filesSpaceName: string): string {
  return `Empty the bin of ${filesSpaceName}?`;
}

export function emptyBinWords(count: number): string {
  return `Its ${count} ${count === 1 ? "item is" : "items are"} deleted for good and can't be restored.`;
}

/** Delete for good's and Empty the bin's line when places link what goes. */
export function deletedForGoodLinkedWords(placeCount: number): string {
  return `${placeCount} ${placeCount === 1 ? "place links" : "places link"} them. Their links show Deleted.`;
}

export function deletedForGoodToast(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"} deleted for good`;
}

export function binEmptiedToast(filesSpaceName: string): string {
  return `The bin of ${filesSpaceName} is empty`;
}

// The History tab.

export const SHOW_OLDER = "Show older";
export const SHOW_WHOLE_FILES_SPACE = "Show the whole Files space";

export function narrowedToFolder(folderPath: string): string {
  return `In ${folderPath} and below`;
}

export function narrowedToFile(name: string): string {
  return `Only ${name}`;
}

/** In place of a narrowed folder's or file's name when it can't be read, as one in the bin. */
export const THIS_FOLDER = "this folder";
export const THIS_FILE = "this file";

export function historyEmptyWords(narrowedTo?: string): string {
  return narrowedTo === undefined
    ? "No change yet. Uploads, moves, deletes and restores made in The Office show here."
    : `No change yet. Uploads, moves, deletes and restores made in The Office in ${narrowedTo} show here.`;
}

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

/** Between a move's or copy's file and where it was: "moved spec.md from Specs to Archive". */
export const CHANGE_SOURCE_WORD = "from";

/** Between a move's, rename's or copy's file and where it went: "moved spec.md to Archive". */
export const CHANGE_TARGET_WORD = "to";

export function showFilesWords(count: number): string {
  return `Show the ${count} files`;
}

/** Before the record an Agent's change was made for: "for <Task>". */
export const FOR_RECORD_WORD = "for";

/** A move's or copy's other Files space when the list of Files spaces doesn't name it. */
export const ANOTHER_FILES_SPACE = "another Files space";

// States.

export const NO_FILES_SPACE =
  "No Files space yet. Add one in Settings to keep files for your Projects in a folder, a bucket or a share.";
export const ADD_A_FILES_SPACE = "Add a Files space";

export function unreachableTitle(filesSpaceName: string): string {
  return `${filesSpaceName} can't be reached`;
}

export function sinceWords(isoTime: string, now: Date = new Date()): string {
  return `Since ${sameDay(isoTime, now) ? new Date(isoTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : dayAndClockOf(isoTime, now)}`;
}

export const TRY_AGAIN = "Try again";
export const TRYING_AGAIN = "Trying again…";

export function beingCopiedWords(copy: NonNullable<FilesSpace["copy"]>): string {
  return `Being copied to its new storage: ${copy.files.done.toLocaleString("en")} of ${copy.files.total.toLocaleString("en")} files · ${sizeWords(copy.bytes.done)} of ${sizeWords(copy.bytes.total)}. It is read-only until the copy ends.`;
}

export function folderNotFound(filesSpaceName: string): string {
  return `This folder isn't in ${filesSpaceName} any more.`;
}

export function fileNotFound(filesSpaceName: string): string {
  return `This file isn't in ${filesSpaceName} any more.`;
}

export function goToRoot(filesSpaceName: string): string {
  return `Open ${filesSpaceName}`;
}

export function inTheBinWords(
  kind: "file" | "folder",
  deleteForGoodAt: string,
  now: Date = new Date(),
): string {
  return `This ${kind} is in the bin until ${dayOf(deleteForGoodAt, now)}.`;
}

export const OPEN_THE_BIN = "Open the Bin";

/** The way to the Bin tab of the Files space whose bin holds it, when that is another one. */
export function openTheBinOf(filesSpaceName: string): string {
  return `Open the Bin of ${filesSpaceName}`;
}

export function readingFolder(folderName: string): string {
  return `Reading ${folderName}…`;
}

export function cantBeRead(folderName: string): string {
  return `${folderName} can't be read`;
}

export const FILES_SPACE_NOT_FOUND = "This Files space isn't in The Office any more.";
export const OPEN_FILES_SPACES = "Open Files spaces";

// A file's page, the Bin and History tabs and the states: words their first drawing left out.

export const READING = "Reading…";
export const PAGE_CANT_BE_READ = "This page can't be read";

/** The Unreachable alert's line of when the Files space last answered. */
export function lastAnsweredWords(isoTime: string, now: Date = new Date()): string {
  return `Last answered ${sameDay(isoTime, now) ? new Date(isoTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : dayAndClockOf(isoTime, now)}`;
}

/** The copy's meter, by its files. */
export const COPY_PROGRESS = "Copy progress";

export const FILE_ACTIONS = "File actions";
export const LINKED_FROM = "Linked from";
export const VERSIONS = "Versions";
export const HISTORY_CARD = "History";

/** The Preview's picture, a button that opens it in the viewer. */
export function openPictureLabel(name: string): string {
  return `Open ${name}`;
}

/** The Preview's text, by its first lines. */
export function firstLinesLabel(lines: number): string {
  return `Its first ${lines} lines`;
}

/** Under a text file the document window shows in part. */
export function restInDownloadWords(shownBytes: number): string {
  return `Only its first ${sizeWords(shownBytes)} shows here. The rest is in the download.`;
}

export function copyPathLabel(path: string): string {
  return `Copy the path ${path}`;
}

export const PATH_NOT_COPIED = "The path couldn't be copied. Select it and copy it instead.";

/** A version's line under its head: "48 KB · In the bin until 9 Jan". */
export function versionLine(size: number, deleteForGoodAt: string, now: Date = new Date()): string {
  return `${sizeWords(size)} · ${inBinUntil(deleteForGoodAt, now)}`;
}

export function cantRestoreTitle(name: string): string {
  return `${name} can't be restored`;
}

// The History: what an entry says after who made it.

/** "3 files", what a folded entry names in place of each file. */
export function foldedFilesWords(count: number): string {
  return `${count.toLocaleString("en")} ${count === 1 ? "file" : "files"}`;
}

export const HIDE_THE_FILES = "Hide the files";
export const HISTORY_LIST = "Changes";
export const NARROWED_TO = "Narrowed to";

// The Bin tab.

export const BIN_TABLE = "Bin";
export const NAME_IN_BIN_COLUMN = "Name";
export const SHOW_MORE = "Show more";
export const BIN_ACTIONS = "Selection";

export function binRowMoreLabel(name: string): string {
  return `More for ${name}`;
}

export const NOT_ALL_RESTORED = "Not everything was restored";

export function restoreLabel(name: string): string {
  return `Restore ${name}`;
}

export function binFindEmptyWords(query: string): string {
  return `Nothing in the bin matches “${query}”.`;
}

/** "Specs › 2026", a path as words show it; the Files space's name for its root. */
export function folderPathWords(path: string, filesSpaceName: string): string {
  return path === "" ? filesSpaceName : path.split("/").join(" › ");
}

/** The folder a path is in, as `folderPathWords` shows it. */
export function parentPathOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** The last part of a path, its file's or folder's name. */
export function nameOfPath(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The folder's name a path is in: its last part, or the Files space's name for the root. */
export function parentNameOf(path: string, filesSpaceName: string): string {
  const parent = parentPathOf(path);
  return parent === "" ? filesSpaceName : nameOfPath(parent);
}

export function fileNotReadWords(status: number): string {
  return `The file couldn't be read (${status}).`;
}
