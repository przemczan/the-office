import type {
  FilesSpaceAddress,
  FilesSpaceEntry,
  FilesSpaceOnClash,
  FilesSpaceWritten,
  ProjectSpaceChoice,
} from "@the-office/contracts";

// What the Files space picker opens for (spec screens/files-space-picker.md, "Where it is"): each
// use names what it picks and what its main action does, so a caller never picks by itself.

/** The work the picker opens for: its Projects' Project spaces make "For this work". */
export interface FilesSpacePickerWork {
  /** In the work's order: the first one's Project space is where Attach and Save start. */
  readonly projectIds: readonly string[];
}

/**
 * The work still being read, as a window opened from an Attachment reads its Task: the picker waits
 * for it before it settles where it starts, so it never opens in one folder and jumps to another.
 */
export const READING_WORK = "reading";

/** The work, or that it is still being read. */
export type FilesSpacePickerWorkOrReading = FilesSpacePickerWork | typeof READING_WORK;

/** A file or folder picked to attach, with its Files space's name. */
export interface PickedEntry {
  readonly filesSpaceName: string;
  readonly entry: FilesSpaceEntry;
}

/** A folder chosen in the picker: its Files space and folder, null for the root. */
export interface PickedFolder {
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly folderId: string | null;
  /** The folder's name, the Files space's name for its root. */
  readonly folderName: string;
}

/** A chosen folder with its path from the Files space's root, "" for the root. */
export type PickedFolderAt = PickedFolder & { readonly path: string };

export type AttachedAs = "links" | "copies";

/**
 * Attach from a Files space: files and folders picked across folders and Files spaces, attached as
 * links or copies. The picker shows the call pending, closes and says so in a toast once it is done,
 * and shows its refusal otherwise.
 */
export interface FilesSpacePickerAttach {
  readonly kind: "attach";
  readonly work?: FilesSpacePickerWorkOrReading;
  /**
   * The work isn't added yet (New Task, Capture an Idea): its window holds the picks until it is,
   * so no toast says they are attached.
   */
  readonly heldUntilAdded?: boolean;
  /**
   * Answers how many were attached (or held), which the toast counts: a link the work has already
   * isn't added again.
   */
  readonly onAttach: (picked: readonly PickedEntry[], as: AttachedAs) => Promise<number>;
}

/**
 * Save to a Files space: a file named `name` saved into the folder chosen. A name already there
 * (`name-already-there` while `onClash` asks) asks Keep both, Replace or Skip in a step and saves
 * again with the answer; done, the picker closes with a toast that opens the file saved.
 */
export interface FilesSpacePickerSave {
  readonly kind: "save";
  readonly work?: FilesSpacePickerWorkOrReading;
  readonly name: string;
  readonly onSave: (folder: PickedFolder, onClash: FilesSpaceOnClash) => Promise<FilesSpaceWritten>;
}

/** Move to… and Copy to…: the folder chosen goes to `onChoose`, which closes the picker itself. */
export interface FilesSpacePickerChoose {
  readonly kind: "move" | "copy";
  readonly title: string;
  readonly chooseLabel: string;
  readonly startAt: { readonly filesSpaceId: string; readonly folderId: string | null };
  /** Words saying why a folder can't be chosen (such as a folder being moved into itself), or undefined. */
  readonly refuse?: (folder: PickedFolderAt) => string | undefined;
  readonly onChoose: (folder: PickedFolder) => void;
}

/**
 * Set the Project space: a new folder named after the Project, made in the folder shown, or the
 * folder shown itself. Another Project's space, or a folder inside or above it, is refused. The
 * picker shows the call pending, closes once it is done, and shows its refusal otherwise.
 */
export interface FilesSpacePickerSetProjectSpace {
  readonly kind: "set-project-space";
  readonly projectId: string;
  readonly projectName: string;
  /** The Project space set; the first Files space's root without it. */
  readonly startAt?: { readonly filesSpaceId: string; readonly folderId: string | null };
  readonly onSet: (choice: ProjectSpaceChoice) => Promise<unknown>;
}

/** The tools' folder chosen, by its own id. */
export type PickedToolsFolder = Omit<PickedFolderAt, "folderId"> & { readonly folderId: string };

/**
 * Choose the tools' folder: the folder shown. One that overlaps a Project space is refused under the
 * picker, naming the Project. The picker shows the call pending, closes once it is done, and shows
 * its refusal otherwise; a caller that asks first answers at once.
 */
export interface FilesSpacePickerSetToolsFolder {
  readonly kind: "set-tools-folder";
  /** The tools' folder now; the first Files space's root without it. */
  readonly startAt?: { readonly filesSpaceId: string; readonly folderId: string | null };
  /** Words saying why else a folder can't be chosen, or undefined. */
  readonly refuse?: (folder: PickedFolderAt) => string | undefined;
  readonly onSet: (folder: PickedToolsFolder) => Promise<unknown>;
}

export type FilesSpacePickerUse =
  | FilesSpacePickerAttach
  | FilesSpacePickerSave
  | FilesSpacePickerChoose
  | FilesSpacePickerSetProjectSpace
  | FilesSpacePickerSetToolsFolder;

/** The addresses the attach routes take, in the order picked. */
export function addressesOf(picked: readonly PickedEntry[]): FilesSpaceAddress[] {
  return picked.map(({ entry }) => ({ filesSpaceId: entry.filesSpaceId, entryId: entry.id }));
}
