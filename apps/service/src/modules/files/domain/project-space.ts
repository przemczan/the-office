import type { FilesSpaceAuthor } from "./files-space-records.js";

/**
 * A Project's Project space as Files keeps it (spec §2.17, "Project space"): one folder of a Files
 * space, by its entry's id, so it follows the folder through moves and renames.
 */
export interface ProjectSpace {
  readonly projectId: string;
  readonly filesSpaceId: string;
  readonly folderEntryId: string;
  readonly setBy: FilesSpaceAuthor;
  readonly setAt: Date;
}

/**
 * A Project space set in a Files space, as an overlap is judged: its folder's key in the index now,
 * null while its folder isn't in the index (in the bin, or gone).
 */
export interface PlacedProjectSpace {
  readonly projectId: string;
  readonly pathKey: string | null;
}

/**
 * Where a Project space's folder is now: there, in the bin, gone (deleted for good, or deleted
 * outside The Office), or in a Files space that is Unreachable.
 */
export type ProjectSpaceState = "there" | "in-the-bin" | "gone" | "unreachable";

/** A Project space as the Project shows it, read now. */
export interface ProjectSpaceShown {
  readonly projectId: string;
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly folderId: string;
  /** Its folder's path ("" for the root), where it was while in the bin; null once gone. */
  readonly path: string | null;
  readonly state: ProjectSpaceState;
}

/** A Project space as its Files space lists it, with the Project's name. */
export interface NamedProjectSpace {
  readonly projectId: string;
  readonly projectName: string;
  readonly folderId: string;
}

/**
 * The other Project's space that a folder at `pathKey` would overlap (spec §2.17, "Project space"):
 * the same folder, one inside it or one above it, in the same Files space; undefined for none. A
 * Project's own space never overlaps its new one (`projectId` is left out for a folder of no
 * Project), and a space whose folder isn't in the index overlaps nothing.
 */
export function overlappingProjectSpace(
  projectId: string | undefined,
  pathKey: string,
  placed: readonly PlacedProjectSpace[],
): PlacedProjectSpace | undefined {
  return placed.find(
    (other) =>
      other.projectId !== projectId &&
      other.pathKey !== null &&
      keysOverlap(pathKey, other.pathKey),
  );
}

/** Whether two folders of one Files space are the same, or one is inside the other, by their keys. */
export function keysOverlap(one: string, other: string): boolean {
  return isAtOrBelow(one, other) || isAtOrBelow(other, one);
}

/** Whether the folder at `pathKey` is the folder at `folderKey` or inside it; the root's key is "". */
export function isAtOrBelow(pathKey: string, folderKey: string): boolean {
  return folderKey === "" || pathKey === folderKey || pathKey.startsWith(`${folderKey}/`);
}
