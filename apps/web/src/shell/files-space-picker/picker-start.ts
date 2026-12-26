import type { FilesSpace } from "@the-office/contracts";
import {
  READING_WORK,
  type FilesSpacePickerUse,
  type FilesSpacePickerWorkOrReading,
} from "./files-space-picker-use.ts";

// Where the picker starts (spec screens/files-space-picker.md, "Where it starts").

/** A Project space as the Places list shows it. */
export interface ProjectSpacePlace {
  readonly filesSpace: FilesSpace;
  readonly projectId: string;
  readonly projectName: string;
  readonly folderId: string;
}

/** A folder the picker shows: its Files space and folder, null for the root. */
export interface PickerPlace {
  readonly filesSpaceId: string;
  readonly folderId: string | null;
}

/** Where this browser keeps the folder Attach or Save used last, one key each. */
export function lastFolderStorageKey(kind: "attach" | "save"): string {
  return `the-office.files-space-picker.last-folder.${kind}`;
}

export function rememberLastFolder(kind: "attach" | "save", place: PickerPlace): void {
  try {
    localStorage.setItem(lastFolderStorageKey(kind), JSON.stringify(place));
  } catch {
    // A browser that keeps nothing starts in the first Files space next time.
  }
}

export function forgetLastFolder(kind: "attach" | "save"): void {
  try {
    localStorage.removeItem(lastFolderStorageKey(kind));
  } catch {
    // Nothing kept, nothing to forget.
  }
}

export function lastFolder(kind: "attach" | "save"): PickerPlace | undefined {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(lastFolderStorageKey(kind)) ?? "null");
    return isPlace(kept) ? kept : undefined;
  } catch {
    return undefined;
  }
}

function isPlace(value: unknown): value is PickerPlace {
  if (typeof value !== "object" || value === null) return false;
  const { filesSpaceId, folderId } = value as Record<string, unknown>;
  return typeof filesSpaceId === "string" && (folderId === null || typeof folderId === "string");
}

/** The Files spaces by name, as the Places list shows them. */
export function byName(filesSpaces: readonly FilesSpace[]): FilesSpace[] {
  return filesSpaces.toSorted((one, other) => one.name.localeCompare(other.name));
}

/** Every Project space set, by its Project's name. */
export function everyProjectSpace(filesSpaces: readonly FilesSpace[]): ProjectSpacePlace[] {
  return filesSpaces
    .flatMap((filesSpace) => filesSpace.projectSpaces.map((space) => ({ filesSpace, ...space })))
    .toSorted((one, other) => one.projectName.localeCompare(other.projectName));
}

/** The Project spaces of the work's Projects, in the work's order; none while it is read. */
export function workSpaces(
  filesSpaces: readonly FilesSpace[],
  work: FilesSpacePickerWorkOrReading | undefined,
): ProjectSpacePlace[] {
  if (work === undefined || work === READING_WORK) return [];
  return work.projectIds.flatMap((projectId) =>
    filesSpaces.flatMap((filesSpace) =>
      filesSpace.projectSpaces
        .filter((space) => space.projectId === projectId)
        .map((space) => ({ filesSpace, ...space })),
    ),
  );
}

/** Where the picker starts, and whether it is the folder this browser remembered. */
export interface PickerStart {
  readonly place: PickerPlace;
  readonly remembered: boolean;
}

/**
 * Attach and Save: the work's first Project space, else the folder this browser used last for the
 * use, else the first Files space's root; undefined while the work is read. Move and Copy: where
 * the items are. Set the Project space and Choose the tools' folder: the one set, else the first
 * Files space's root.
 */
export function startOf(
  use: FilesSpacePickerUse,
  filesSpaces: readonly FilesSpace[],
): PickerStart | undefined {
  if (use.kind === "set-project-space" || use.kind === "set-tools-folder") {
    const { startAt } = use;
    return startAt !== undefined && filesSpaces.some(({ id }) => id === startAt.filesSpaceId)
      ? { place: startAt, remembered: false }
      : rootOfFirst(filesSpaces);
  }
  if (use.kind !== "attach" && use.kind !== "save") {
    return { place: use.startAt, remembered: false };
  }
  if (use.work === READING_WORK) return undefined;
  const first = workSpaces(filesSpaces, use.work)[0];
  if (first !== undefined) {
    return {
      place: { filesSpaceId: first.filesSpace.id, folderId: first.folderId },
      remembered: false,
    };
  }
  const last = lastFolder(use.kind);
  if (last !== undefined && filesSpaces.some(({ id }) => id === last.filesSpaceId)) {
    return { place: last, remembered: true };
  }
  return rootOfFirst(filesSpaces);
}

/** The first Files space's root, by name. */
export function rootOfFirst(filesSpaces: readonly FilesSpace[]): PickerStart | undefined {
  const firstByName = byName(filesSpaces)[0];
  return firstByName === undefined
    ? undefined
    : { place: { filesSpaceId: firstByName.id, folderId: null }, remembered: false };
}
