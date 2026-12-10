import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceEntryMoved,
  ProjectSpaceSet,
  ProjectSpaceUnset,
  type MadeBy,
} from "../domain/files-space-events.js";
import {
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { pathKey, pathRefusals, sameName, storedName } from "../domain/names.js";
import {
  overlappingProjectSpace,
  type NamedProjectSpace,
  type PlacedProjectSpace,
  type ProjectSpace,
  type ProjectSpaceShown,
  type ProjectSpaceState,
} from "../domain/project-space.js";
import { FilesSpaceBinRepository } from "../ports/files-space-bin-repository.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { ProjectNames } from "../ports/project-names.js";
import { ProjectSpaceRepository } from "../ports/project-space-repository.js";
import { FilesSpaceFiles } from "./files-space-files.js";
import { childPath } from "./files-space-writes.js";

/** A Project space to set: a folder that exists, or a new folder named after the Project in `newFolderIn`. */
export type ProjectSpaceChoice =
  | { readonly filesSpaceId: string; readonly folderId: string }
  | { readonly filesSpaceId: string; readonly newFolderIn: string };

/**
 * The Project spaces (spec §2.17, "Project space"): set on a folder that exists or a new one named
 * after the Project, never overlapping another Project's, kept by the folder's id so it follows
 * moves and renames, and unset with its Files space (`FilesSpaces.remove`). Projects reads them
 * through its own port, which the composition root fills with this service.
 */
@Injectable()
export class ProjectSpaces implements OnModuleInit {
  constructor(
    private readonly repository: ProjectSpaceRepository,
    private readonly filesSpaces: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly bin: FilesSpaceBinRepository,
    private readonly files: FilesSpaceFiles,
    private readonly projectNames: ProjectNames,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(FilesSpaceEntryMoved, async ({ filesSpaceId, toFilesSpaceId }) => {
      if (toFilesSpaceId !== filesSpaceId) await this.repository.followFolders();
    });
  }

  /**
   * Sets the Project's Project space, refused when the folder is another Project's space, inside it
   * or above it, naming that Project. A new folder is named after the Project, refused when its
   * folder already holds that name or the name breaks the name rule.
   */
  async set(
    projectId: string,
    choice: ProjectSpaceChoice,
    madeBy: MadeBy,
  ): Promise<ProjectSpaceShown> {
    const projectName = await this.projectName(projectId);
    const filesSpace = await this.filesSpaceOf(choice.filesSpaceId);
    const { space, folder } = await this.namingTheOverlapped(async () => {
      const chosenFolder =
        "folderId" in choice
          ? await this.folderOf(filesSpace, choice.folderId)
          : await this.newFolder(filesSpace, choice.newFolderIn, projectId, projectName, madeBy);
      const chosenSpace: ProjectSpace = {
        projectId,
        filesSpaceId: filesSpace.id,
        folderEntryId: chosenFolder.id,
        setBy: madeBy.author,
        setAt: this.schedule.now(),
      };
      await this.repository.set(chosenSpace, (placed) =>
        refuseOverlap(projectId, filesSpace, chosenFolder.path, chosenFolder.pathKey, placed),
      );
      return { space: chosenSpace, folder: chosenFolder };
    });
    await this.events.publish(new ProjectSpaceSet(projectId, filesSpace.id, folder.id, madeBy));
    return this.shown(space, filesSpace);
  }

  /** Unsets the Project's Project space; its folder and files stay. Nothing to do when none is set. */
  async unset(projectId: string, madeBy: MadeBy): Promise<void> {
    await this.projectName(projectId);
    const unset = await this.repository.unset(projectId);
    if (unset !== undefined) {
      await this.events.publish(new ProjectSpaceUnset(projectId, unset.filesSpaceId, madeBy));
    }
  }

  /** The Project's Project space, read now; undefined when none is set. */
  async of(projectId: string): Promise<ProjectSpaceShown | undefined> {
    const space = await this.repository.of(projectId);
    if (space === undefined) return undefined;
    const filesSpace = await this.filesSpaces.get(space.filesSpaceId);
    return filesSpace && this.shown(space, filesSpace);
  }

  /** Every Project space set, read now, by Project. */
  async all(): Promise<ReadonlyMap<string, ProjectSpaceShown>> {
    const filesSpaces = new Map((await this.filesSpaces.list()).map((each) => [each.id, each]));
    const shown = new Map<string, ProjectSpaceShown>();
    for (const space of await this.repository.all()) {
      const filesSpace = filesSpaces.get(space.filesSpaceId);
      if (filesSpace !== undefined) shown.set(space.projectId, await this.shown(space, filesSpace));
    }
    return shown;
  }

  /** The Project spaces set in each Files space, by its id, with their Projects' names. */
  async named(): Promise<ReadonlyMap<string, readonly NamedProjectSpace[]>> {
    const spaces = await this.repository.all();
    const names = new Map(
      (await this.projectNames.namesOf(spaces.map(({ projectId }) => projectId))).map(
        ({ projectId, name }) => [projectId, name],
      ),
    );
    const byFilesSpace = new Map<string, NamedProjectSpace[]>();
    for (const { projectId, filesSpaceId, folderEntryId } of spaces) {
      const projectName = names.get(projectId);
      if (projectName === undefined) continue;
      const named = byFilesSpace.get(filesSpaceId) ?? [];
      named.push({ projectId, projectName, folderId: folderEntryId });
      byFilesSpace.set(filesSpaceId, named);
    }
    return byFilesSpace;
  }

  /** The Project spaces set in one Files space, with their Projects' names. */
  async namedIn(filesSpaceId: string): Promise<readonly NamedProjectSpace[]> {
    return (await this.named()).get(filesSpaceId) ?? [];
  }

  private async projectName(projectId: string): Promise<string> {
    const [project] = await this.projectNames.namesOf([projectId]);
    if (project === undefined) throw new FilesSpaceNotFound(`There is no Project "${projectId}".`);
    return project.name;
  }

  private async filesSpaceOf(id: string): Promise<FilesSpace> {
    const filesSpace = await this.filesSpaces.get(id);
    if (filesSpace === undefined) throw FilesSpaceNotFound.filesSpace(id);
    return filesSpace;
  }

  private async folderOf(filesSpace: FilesSpace, folderId: string): Promise<IndexedEntry> {
    const folder = await this.index.entry(filesSpace.id, folderId);
    if (folder === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, folderId);
    if (folder.kind !== "folder") {
      throw new FilesSpaceRefused([`${folder.path} is a file; a Project space is a folder.`]);
    }
    return folder;
  }

  /**
   * Makes the folder named after the Project in `parentId`, once its name keeps the rule, its folder
   * doesn't hold the name and it overlaps no other Project's space, so a refusal leaves no folder.
   */
  private async newFolder(
    filesSpace: FilesSpace,
    parentId: string,
    projectId: string,
    projectName: string,
    madeBy: MadeBy,
  ): Promise<IndexedEntry> {
    const parent = await this.folderOf(filesSpace, parentId);
    const name = storedName(projectName);
    const path = childPath(parent.path, name);
    const refusals = pathRefusals(path);
    if (refusals.length > 0) {
      throw new FilesSpaceRefused([`A folder can't be named ${projectName}:`, ...refusals]);
    }
    const alreadyThere = new FilesSpaceRefused([
      `${folderWords(filesSpace, parent.path)} already holds ${projectName}. Open it and pick The folder below to use it.`,
    ]);
    const children = await this.index.children(filesSpace.id, parent.id);
    if (children.some((child) => sameName(child.name, name))) throw alreadyThere;
    const placed = (await this.repository.all())
      .filter((space) => space.filesSpaceId === filesSpace.id)
      .map(async ({ projectId: other, folderEntryId }) => ({
        projectId: other,
        pathKey: (await this.index.entry(filesSpace.id, folderEntryId))?.pathKey ?? null,
      }));
    refuseOverlap(projectId, filesSpace, path, pathKey(path), await Promise.all(placed));
    try {
      const made = await this.files.makeFolder(
        { filesSpaceId: filesSpace.id, folderId: parent.id, name, onClash: "ask" },
        madeBy,
      );
      if (made === null) throw alreadyThere;
      return made;
    } catch (error) {
      if (error instanceof FilesSpaceNameTaken) throw alreadyThere;
      throw error;
    }
  }

  /** Runs `work`, refusing an overlap it found with the other Project's name (spec §2.17, "Project space"). */
  private async namingTheOverlapped<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof Overlap)) throw error;
      const [other] = await this.projectNames.namesOf([error.otherProjectId]);
      throw new FilesSpaceRefused([
        `${error.folder} overlaps ${other?.name ?? error.otherProjectId}'s Project space.`,
      ]);
    }
  }

  /** The Project space as the Project shows it: where its folder is now, and its state. */
  private async shown(space: ProjectSpace, filesSpace: FilesSpace): Promise<ProjectSpaceShown> {
    const folder = await this.index.entry(filesSpace.id, space.folderEntryId);
    const place = folder
      ? { path: folder.path, state: "there" as const }
      : await this.binPlace(space);
    return {
      projectId: space.projectId,
      filesSpaceId: filesSpace.id,
      filesSpaceName: filesSpace.name,
      folderId: space.folderEntryId,
      path: place.path,
      state: filesSpace.unreachable === null ? place.state : "unreachable",
    };
  }

  /** Where a folder not in the index is: in the bin by itself or inside a folder deleted, or gone. */
  private async binPlace({
    filesSpaceId,
    folderEntryId,
  }: ProjectSpace): Promise<{ readonly path: string | null; readonly state: ProjectSpaceState }> {
    const [own] = await this.bin.latestOfEntries(filesSpaceId, [folderEntryId]);
    if (own !== undefined && own.deletedForGoodAt === null) {
      return { path: own.wasAt, state: "in-the-bin" };
    }
    for (const item of await this.bin.inBin(filesSpaceId)) {
      const below = item.entriesBelow.find(({ id }) => id === folderEntryId);
      if (below !== undefined) return { path: `${item.wasAt}/${below.path}`, state: "in-the-bin" };
    }
    return { path: null, state: "gone" };
  }
}

/** A folder that is another Project's space, or inside or above it, before that Project's name is read. */
class Overlap extends Error {
  constructor(
    readonly folder: string,
    readonly otherProjectId: string,
  ) {
    super(`${folder} overlaps the Project space of Project "${otherProjectId}".`);
    this.name = "Overlap";
  }
}

function refuseOverlap(
  projectId: string,
  filesSpace: FilesSpace,
  path: string,
  key: string,
  placed: readonly PlacedProjectSpace[],
): void {
  const other = overlappingProjectSpace(projectId, key, placed);
  if (other !== undefined) throw new Overlap(folderWords(filesSpace, path), other.projectId);
}

/** A folder as a refusal names it: its path, or its Files space's name for the root. */
function folderWords(filesSpace: FilesSpace, path: string): string {
  return path === "" ? filesSpace.name : path;
}
