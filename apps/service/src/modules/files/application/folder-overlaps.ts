import type { FilesSpace } from "../domain/files-space.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { overlappingProjectSpace, type PlacedProjectSpace } from "../domain/project-space.js";
import type { ProjectNames } from "../ports/project-names.js";

// A folder to set as a Project space or as the tools' folder, judged against the Project spaces
// (spec §2.17, "Project space", "The tools' folder").

/** A folder that is a Project space, or inside or above it, before that Project's name is read. */
class Overlap extends Error {
  constructor(
    readonly folder: string,
    readonly otherProjectId: string,
  ) {
    super(`${folder} overlaps the Project space of Project "${otherProjectId}".`);
    this.name = "Overlap";
  }
}

/** Throws when the folder overlaps a Project space, the Project's own (`projectId`) left out. */
export function refuseOverlap(
  projectId: string | undefined,
  filesSpace: FilesSpace,
  folder: { readonly path: string; readonly pathKey: string },
  placed: readonly PlacedProjectSpace[],
): void {
  const other = overlappingProjectSpace(projectId, folder.pathKey, placed);
  if (other !== undefined) throw new Overlap(folderWords(filesSpace, folder.path), other.projectId);
}

/** Runs `work`, refusing an overlap `refuseOverlap` found with the Project's name. */
export async function namingTheOverlapped<Result>(
  projectNames: ProjectNames,
  work: () => Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof Overlap)) throw error;
    const [other] = await projectNames.namesOf([error.otherProjectId]);
    throw new FilesSpaceRefused([
      `${error.folder} overlaps ${other?.name ?? error.otherProjectId}'s Project space.`,
    ]);
  }
}

/** A folder as a refusal names it: its path, or its Files space's name for the root. */
export function folderWords(filesSpace: FilesSpace, path: string): string {
  return path === "" ? filesSpace.name : path;
}
