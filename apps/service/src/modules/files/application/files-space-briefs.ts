import { Injectable } from "@nestjs/common";
import { FilesSpaceIndexRepository } from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { ProjectSpaceRepository } from "../ports/project-space-repository.js";
import { WorkPlaces, type WorkOfThread } from "../ports/work-places.js";

/** A Files space as a Brief names it. */
export interface BriefedFilesSpace {
  readonly name: string;
  readonly unreachable: boolean;
}

/** One of the work's places as a Brief names it: its Files space's name and its path ("" the root). */
export interface BriefedWorkPlace {
  readonly filesSpaceName: string;
  readonly path: string;
}

/** What a Brief says of the Files spaces: each by name, and the work's places. */
export interface FilesSpacesBriefed {
  readonly filesSpaces: readonly BriefedFilesSpace[];
  readonly workPlaces: readonly BriefedWorkPlace[];
}

/**
 * The Brief's Files spaces part (spec §2.5, "The Brief"; §2.17, "The work's places"): every Files
 * space by name, whether it is Unreachable, and the work's places by path, never what they hold.
 * Conversations reads it through its own registry, which the composition root fills.
 */
@Injectable()
export class FilesSpaceBriefs {
  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly projectSpaces: ProjectSpaceRepository,
    private readonly workPlaces: WorkPlaces,
  ) {}

  /** The part for `work`; no work's places for a Thread on no work. */
  async forWork(work: WorkOfThread | undefined): Promise<FilesSpacesBriefed> {
    const filesSpaces = await this.repository.list();
    const names = new Map(filesSpaces.map(({ id, name }) => [id, name]));
    const briefed = filesSpaces.map(({ name, unreachable }) => ({
      name,
      unreachable: unreachable !== null,
    }));
    if (work === undefined) return { filesSpaces: briefed, workPlaces: [] };
    const { projectIds, linkedEntries } = await this.workPlaces.ofWork(work);
    const places: { filesSpaceId: string; entryId: string }[] = [];
    for (const projectId of projectIds) {
      const space = await this.projectSpaces.of(projectId);
      if (space) places.push({ filesSpaceId: space.filesSpaceId, entryId: space.folderEntryId });
    }
    places.push(...linkedEntries);
    const workPlaces: BriefedWorkPlace[] = [];
    const seen = new Set<string>();
    for (const { filesSpaceId, entryId } of places) {
      const entry =
        (await this.index.entry(filesSpaceId, entryId)) ??
        (await this.index.entryAnywhere(entryId));
      const filesSpaceName = entry && names.get(entry.filesSpaceId);
      // A place in the bin or gone names nothing to write in.
      if (entry === undefined || filesSpaceName === undefined) continue;
      const key = `${entry.filesSpaceId}\u0000${entry.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      workPlaces.push({ filesSpaceName, path: entry.path });
    }
    return { filesSpaces: briefed, workPlaces };
  }
}
