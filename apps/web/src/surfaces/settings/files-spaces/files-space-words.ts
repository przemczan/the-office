import type { FilesSpace, FilesSpaceCopy } from "@the-office/contracts";
import { sizeWords } from "../../../shell/files-spaces/files-space-words.ts";
import { clockOf, dayAndClockOf, sameDay } from "../../../shell/time.ts";

// Settings › Files spaces' words (spec screens/settings.md, "Files spaces").

export const FILES_SPACES_LIST = "Files spaces";
export const ADD_A_FILES_SPACE = "Add a Files space";
export const ALL_FILES_SPACES = "All Files spaces";
export const NO_FILES_SPACE_YET =
  "No Files space yet. Add one to keep files for your Projects in a folder, a bucket or a share.";
export const OPEN_IN_FILES_SPACES = "Open in Files spaces";
export const NO_PROJECT_SPACE_HERE = "No Project space is set here.";
export const BEING_COPIED = "Being copied to its new storage";
export const CHECKING_THE_STORAGE = "Checking the storage…";
export const COPY_PROGRESS = "Copy progress";
export const UNREACHABLE = "Unreachable";
export const COMPOSE_FOLDER_HINT =
  "On the Compose install, mount this folder into the container first.";

/** "Reachable · answered 14:02", "Reachable · answered 25 Oct, 14:02", or "Reachable" before any answer. */
export function reachableWords(lastAnsweredAt: string | null, now: Date = new Date()): string {
  if (lastAnsweredAt === null) return "Reachable";
  return `Reachable · answered ${sameDay(lastAnsweredAt, now) ? clockOf(lastAnsweredAt) : dayAndClockOf(lastAnsweredAt, now)}`;
}

/** "1,204 of 3,880 files · 2.1 GB of 6.8 GB". */
export function copiedOfWords(copy: FilesSpaceCopy): string {
  return `${copy.files.done.toLocaleString("en")} of ${copy.files.total.toLocaleString("en")} files · ${sizeWords(copy.bytes.done)} of ${sizeWords(copy.bytes.total)}`;
}

export function copyNotFinishedWords(filesSpaceName: string): string {
  return `The copy didn't finish, so ${filesSpaceName} stays on its old storage`;
}

export function readOnlyWhileCopiedWords(filesSpaceName: string): string {
  return `${filesSpaceName} is read-only while it is copied.`;
}

export function removeTitleOf(filesSpaceName: string): string {
  return `Remove ${filesSpaceName}?`;
}

/** The Remove window's words, with how many Project spaces it unsets. */
export function removeWords(filesSpace: Pick<FilesSpace, "projectSpaces">): string {
  const count = filesSpace.projectSpaces.length;
  const unset =
    count === 1
      ? "1 Project space set in it is unset"
      : `${count} Project spaces set in it are unset`;
  return `The Office forgets it. Its files, its bin among them, stay in the storage. ${unset}, and links into it show Files space removed.`;
}

/** How many tools lose their folder as its Files space is removed; undefined for none. */
export function toolsKeepFilesWords(toolCount: number): string | undefined {
  if (toolCount === 0) return undefined;
  return toolCount === 1
    ? "1 tool keeps its files there. The files stay in the storage, and the tool's new folder starts empty."
    : `${toolCount} tools keep their files there. The files stay in the storage, and each tool's new folder starts empty.`;
}

export function changeStorageTitleOf(filesSpaceName: string): string {
  return `Change ${filesSpaceName}'s storage`;
}

export function copyTheFilesThereWords(filesSpaceName: string): string {
  return `The new place must be empty. ${filesSpaceName} is read-only until every file is copied and checked.`;
}

export const USE_WHAT_IS_THERE_WORDS =
  "It switches at once and rescans. A file not found there shows Gone in its links.";
