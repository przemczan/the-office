import type { PlacedProjectSpace, ProjectSpace } from "../domain/project-space.js";
import type { EntryToKeep } from "./files-space-index-repository.js";
import { ProjectNames } from "./project-names.js";
import { ProjectSpaceRepository } from "./project-space-repository.js";

/** The Project spaces in memory, their folders' keys read from the index's stand-in. */
export class ProjectSpaceRepositoryForTests extends ProjectSpaceRepository {
  readonly spaces = new Map<string, ProjectSpace>();

  constructor(private readonly index: { readonly entries: ReadonlyMap<string, EntryToKeep> }) {
    super();
  }

  of(projectId: string): Promise<ProjectSpace | undefined> {
    return Promise.resolve(this.spaces.get(projectId));
  }

  all(): Promise<readonly ProjectSpace[]> {
    return Promise.resolve([...this.spaces.values()]);
  }

  set(space: ProjectSpace, judge: (placed: readonly PlacedProjectSpace[]) => void): Promise<void> {
    judge(
      [...this.spaces.values()]
        .filter(({ filesSpaceId }) => filesSpaceId === space.filesSpaceId)
        .map(({ projectId, folderEntryId }) => ({
          projectId,
          pathKey: this.index.entries.get(folderEntryId)?.pathKey ?? null,
        })),
    );
    this.spaces.set(space.projectId, space);
    return Promise.resolve();
  }

  unset(projectId: string): Promise<ProjectSpace | undefined> {
    const space = this.spaces.get(projectId);
    this.spaces.delete(projectId);
    return Promise.resolve(space);
  }

  followFolders(): Promise<void> {
    for (const space of this.spaces.values()) {
      const folder = this.index.entries.get(space.folderEntryId);
      if (folder !== undefined && folder.filesSpaceId !== space.filesSpaceId) {
        this.spaces.set(space.projectId, { ...space, filesSpaceId: folder.filesSpaceId });
      }
    }
    return Promise.resolve();
  }

  /** Forgets the Project spaces set in a Files space, as removing it does; answers their Projects. */
  forgetIn(filesSpaceId: string): string[] {
    const forgotten = [...this.spaces.values()].filter(
      (space) => space.filesSpaceId === filesSpaceId,
    );
    for (const { projectId } of forgotten) this.spaces.delete(projectId);
    return forgotten.map(({ projectId }) => projectId);
  }
}

/** The Projects The Office knows, by id, with their names; none until a test names some. */
export class ProjectNamesForTests extends ProjectNames {
  readonly names = new Map<string, string>();

  namesOf(
    ids: readonly string[],
  ): Promise<readonly { readonly projectId: string; readonly name: string }[]> {
    return Promise.resolve(
      ids.flatMap((projectId) => {
        const name = this.names.get(projectId);
        return name === undefined ? [] : [{ projectId, name }];
      }),
    );
  }
}
