// The Files space picker's own words (spec screens/files-space-picker.md). They stay beside it, as
// the picker moves to the shell as one folder; the words it shares with the Files spaces page come
// from `../files-spaces-words.ts` until then.

export const PLACES = "Places";
export const FILES_SPACES_GROUP = "Files spaces";
export const PROJECT_SPACES_GROUP = "Project spaces";
export const FOLDER_CRUMB = "Folder";
export const NEW_FOLDER = "New folder";
export const NAME_FIELD = "Name";
export const MAKE_FOLDER = "Make folder";
export const SHOW_MORE = "Show more";
export const EMPTY_FOLDER = "This folder is empty.";
export const NO_FILES_SPACE =
  "No Files space yet. Add one in Settings to keep files for your Projects in a folder, a bucket or a share.";
export const OPEN_SETTINGS = "Open Settings › Files spaces";
export const TRY_AGAIN = "Try again";
export const TRYING_AGAIN = "Trying again…";
export const FILES_SPACES_UNREADABLE = "The Files spaces can't be read";

/** The listing's name for screen readers: "Folders in <folder>". */
export function listingLabel(folderName: string): string {
  return `Folders in ${folderName}`;
}

/** Why a folder of an Unreachable Files space can't be chosen. */
export function unreachableWords(filesSpaceName: string): string {
  return `${filesSpaceName} is unreachable.`;
}

/** Why a folder of a Files space being copied can't be chosen. */
export function beingCopiedWords(filesSpaceName: string): string {
  return `${filesSpaceName} is read-only while it is copied.`;
}

export function readingFolder(folderName: string): string {
  return `Reading ${folderName}…`;
}

export function cantBeRead(folderName: string): string {
  return `${folderName} can't be read`;
}

export function unreachableTitle(filesSpaceName: string): string {
  return `${filesSpaceName} can't be reached`;
}

export function newFolderIn(folderName: string): string {
  return `New folder in ${folderName}`;
}

export function nameAlreadyInFolder(name: string, folderName: string): string {
  return `${name} is already in ${folderName}.`;
}

export const NAME_NEEDED = "A name can't be empty.";

/** "Design docs › Projects › the-office": a folder's path, the choose button's tooltip. */
export function pickerFolderPathWords(filesSpaceName: string, path: string): string {
  return path === "" ? filesSpaceName : `${filesSpaceName} › ${path.replaceAll("/", " › ")}`;
}
