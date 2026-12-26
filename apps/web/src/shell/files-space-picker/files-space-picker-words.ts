// The Files space picker's own words (spec screens/files-space-picker.md). Kinds, sizes and times
// are the shell's Files space words (`../files-spaces/files-space-words.ts`), shared with the Files
// spaces page.

export const ATTACH_TITLE = "Attach from a Files space";
export const SAVE_TITLE = "Save to a Files space";

export const PLACES = "Places";
export const FOR_THIS_WORK_GROUP = "For this work";
export const FILES_SPACES_GROUP = "Files spaces";
export const PROJECT_SPACES_GROUP = "Project spaces";
export const FOLDER_CRUMB = "Folder";
export const FIND_BY_NAME = "Find by name";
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

// Find by name.

/** The matches' list for screen readers. */
export function matchesLabel(name: string): string {
  return `Matches for ${name}`;
}

export function findingWords(name: string): string {
  return `Finding “${name}”…`;
}

export function noMatchWords(filesSpaceName: string, name: string): string {
  return `Nothing in ${filesSpaceName} matches “${name}”.`;
}

export const FIND_UNREADABLE = "The matches can't be read";

// Attaching.

/** "Attach 3 links", the main action; "Attach links" while nothing is picked. */
export function attachLinksLabel(count: number): string {
  if (count === 0) return "Attach links";
  return count === 1 ? "Attach 1 link" : `Attach ${count} links`;
}

export const ATTACH_COPIES = "Attach copies";
export const PICK_FIRST = "Pick a file or folder first.";
export const FOLDER_IS_A_LINK = "A folder is always attached as a link.";

export function overAttachLimit(limit: number): string {
  return `At most ${limit} files and folders are attached at once.`;
}

export function pickLabel(name: string): string {
  return `Pick ${name}`;
}

export function leaveOutLabel(name: string): string {
  return `Leave out ${name}`;
}

export const PICKED_STRIP = "Picked";

export function pickedWords(count: number): string {
  return `${count} picked`;
}

export function linksAttachedToast(count: number): string {
  return count === 1 ? "1 link attached" : `${count} links attached`;
}

export function copiesAttachedToast(count: number): string {
  return count === 1 ? "1 copy attached" : `${count} copies attached`;
}

export const NOT_ATTACHED = "Nothing was attached";

// Saving.

export const SAVE_HERE = "Save here";

/** "notes.md saved to Design docs › Specs.", the toast Save ends with (spec screens/task-page.md). */
export function savedToast(name: string, filesSpaceName: string, folderPath: string): string {
  return `${name} saved to ${pickerFolderPathWords(filesSpaceName, folderPath)}.`;
}

export const OPEN = "Open";
export const NOT_SAVED = "It wasn't saved";

// Setting a Project space.

export const SET_PROJECT_SPACE_TITLE = "Set the Project space";
export const PROJECT_SPACE_FORM = "The Project space is";
export const A_NEW_FOLDER = "A new folder";
export const THE_FOLDER_BELOW = "The folder below";
export const SET_AS_PROJECT_SPACE = "Set as Project space";
export const MAKE_THE_FOLDER_AND_SET_IT = "Make the folder and set it";
export const NOT_SET = "The Project space wasn't set";

export function newFolderNamedWords(projectName: string): string {
  return `Named ${projectName}, made in the folder below.`;
}

/** Why a folder can't be a Project space: another Project's space is it, inside it or above it. */
export function overlapsWords(folderName: string, projectName: string): string {
  return `${folderName} overlaps ${projectName}'s Project space.`;
}

/** Why A new folder can't be made in the folder shown: one of the Project's name is there. */
export function alreadyHoldsWords(folderName: string, projectName: string): string {
  return `${folderName} already holds ${projectName}. Open it and pick The folder below to use it.`;
}

// Choosing the tools' folder (spec screens/settings.md, "Tool shelf").

export const CHOOSE_TOOLS_FOLDER_TITLE = "Choose the tools' folder";
export const USE_AS_TOOLS_FOLDER = "Use as the tools' folder";
export const TOOLS_FOLDER_NOT_CHANGED = "Nothing was changed";
