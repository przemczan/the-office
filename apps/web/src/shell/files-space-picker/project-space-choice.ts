import type { FilesSpaceEntry, Project, ProjectSpaceChoice } from "@the-office/contracts";
import type { FilesSpacePickerSetProjectSpace, PickedFolderAt } from "./files-space-picker-use.ts";
import { alreadyHoldsWords, overlapsWords } from "./files-space-picker-words.ts";

// Set the Project space's form and refusals (spec screens/files-space-picker.md, "Setting a Project
// space"); the service refuses an overlap too, so these only say it before the call.

/** The form's two options: A new folder made in the folder shown, or the folder shown itself. */
export type ProjectSpaceAs = "new-folder" | "folder-below";

/** Whether two folders' paths in one Files space overlap: the same, or one inside the other. */
export function pathsOverlap(one: string, other: string): boolean {
  // The root, "", is above every folder.
  if (one === "" || other === "") return true;
  return one === other || one.startsWith(`${other}/`) || other.startsWith(`${one}/`);
}

/**
 * Why the folder shown can't take the Project space, or undefined when it can: with A new folder, a
 * folder of the Project's name already in it; then another Project's space at, inside or above the
 * folder the Project space would be. The Project's own space set now never counts.
 */
export function projectSpaceRefusal(
  use: FilesSpacePickerSetProjectSpace,
  as: ProjectSpaceAs,
  chosen: PickedFolderAt,
  entries: readonly FilesSpaceEntry[],
  projects: readonly Project[],
): string | undefined {
  const newFolder = as === "new-folder";
  if (
    newFolder &&
    entries.some(({ kind, name }) => kind === "folder" && name === use.projectName)
  ) {
    return alreadyHoldsWords(chosen.folderName, use.projectName);
  }
  const path = newFolder
    ? chosen.path === ""
      ? use.projectName
      : `${chosen.path}/${use.projectName}`
    : chosen.path;
  return overlapRefusal(
    { ...chosen, path, folderName: newFolder ? use.projectName : chosen.folderName },
    projects.filter(({ id }) => id !== use.projectId),
  );
}

/** Why a folder that may overlap no Project space of `projects` can't be chosen, naming the Project. */
export function overlapRefusal(
  { filesSpaceId, path, folderName }: Pick<PickedFolderAt, "filesSpaceId" | "path" | "folderName">,
  projects: readonly Project[],
): string | undefined {
  const overlapping = projects.find(
    ({ projectSpace }) =>
      projectSpace !== null &&
      projectSpace.filesSpaceId === filesSpaceId &&
      projectSpace.path !== null &&
      pathsOverlap(path, projectSpace.path),
  );
  return overlapping && overlapsWords(folderName, overlapping.name);
}

/** The choice the service takes, by the folder shown's id (its root's too). */
export function projectSpaceChoiceOf(
  as: ProjectSpaceAs,
  filesSpaceId: string,
  folderId: string,
): ProjectSpaceChoice {
  return as === "new-folder" ? { filesSpaceId, newFolderIn: folderId } : { filesSpaceId, folderId };
}
