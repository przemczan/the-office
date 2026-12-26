import type { PlacedProjectSpace, ProjectSpace } from "../domain/project-space.js";
import type { ToolsFolderSetting } from "../domain/tools-folder.js";
import type { EntryToKeep } from "./files-space-index-repository.js";
import { ProjectNames } from "./project-names.js";
import { ProjectSpaceRepository } from "./project-space-repository.js";
import { ToolsFolderRepository } from "./tools-folder-repository.js";

/** The Project spaces in memory, their folders' keys read from the index's stand-in. */
export class ProjectSpaceRepositoryForTests extends ProjectSpaceRepository {
  readonly spaces = new Map<string, ProjectSpace>();
  /** Held here, as a set of either reads the other (`ToolsFolderRepositoryForTests`). */
  toolsFolder: ToolsFolderSetting | undefined;

  constructor(private readonly index: { readonly entries: ReadonlyMap<string, EntryToKeep> }) {
    super();
  }

  of(projectId: string): Promise<ProjectSpace | undefined> {
    return Promise.resolve(this.spaces.get(projectId));
  }

  all(): Promise<readonly ProjectSpace[]> {
    return Promise.resolve([...this.spaces.values()]);
  }

  placedIn(filesSpaceId: string): Promise<readonly PlacedProjectSpace[]> {
    return Promise.resolve(this.placed(filesSpaceId));
  }

  placed(inFilesSpaceId: string): PlacedProjectSpace[] {
    return [...this.spaces.values()]
      .filter(({ filesSpaceId }) => filesSpaceId === inFilesSpaceId)
      .map(({ projectId, folderEntryId }) => ({
        projectId,
        pathKey: this.keyOf(folderEntryId),
      }));
  }

  // Async, so a judge's refusal rejects as the transaction's does.
  async set(
    space: ProjectSpace,
    judge: (placed: readonly PlacedProjectSpace[], toolsFolderKey: string | null) => void,
  ): Promise<void> {
    judge(
      this.placed(space.filesSpaceId),
      this.toolsFolder?.filesSpaceId === space.filesSpaceId
        ? this.keyOf(this.toolsFolder.folderEntryId)
        : null,
    );
    this.spaces.set(space.projectId, space);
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

  /**
   * Forgets the Project spaces, and the tools' folder, set in a Files space, as removing it does;
   * answers the Projects.
   */
  forgetIn(filesSpaceId: string): string[] {
    if (this.toolsFolder?.filesSpaceId === filesSpaceId) this.toolsFolder = undefined;
    const forgotten = [...this.spaces.values()].filter(
      (space) => space.filesSpaceId === filesSpaceId,
    );
    for (const { projectId } of forgotten) this.spaces.delete(projectId);
    return forgotten.map(({ projectId }) => projectId);
  }

  private keyOf(folderId: string): string | null {
    return this.index.entries.get(folderId)?.pathKey ?? null;
  }
}

/** The tools' folder in memory, beside the Project spaces it is judged against. */
export class ToolsFolderRepositoryForTests extends ToolsFolderRepository {
  constructor(
    private readonly projectSpaces: ProjectSpaceRepositoryForTests,
    private readonly index: { readonly entries: ReadonlyMap<string, EntryToKeep> },
  ) {
    super();
  }

  current(): Promise<ToolsFolderSetting | undefined> {
    return Promise.resolve(this.projectSpaces.toolsFolder);
  }

  async set(
    setting: ToolsFolderSetting,
    judge: (placed: readonly PlacedProjectSpace[]) => void,
  ): Promise<void> {
    judge(this.projectSpaces.placed(setting.filesSpaceId));
    this.projectSpaces.toolsFolder = setting;
  }

  followFolder(): Promise<void> {
    const setting = this.projectSpaces.toolsFolder;
    const folder = setting && this.index.entries.get(setting.folderEntryId);
    if (setting !== undefined && folder !== undefined) {
      this.projectSpaces.toolsFolder = { ...setting, filesSpaceId: folder.filesSpaceId };
    }
    return Promise.resolve();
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
