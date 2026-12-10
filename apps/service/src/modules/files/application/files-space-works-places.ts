import { Injectable } from "@nestjs/common";
import type { OnClash } from "../domain/files-space-records.js";
import { pathKey } from "../domain/names.js";
import {
  childKey,
  placeOf,
  type PlaceTouched,
  type WorksPlace,
  type WritePlaceKind,
} from "../domain/works-places.js";
import { FilesSpaceBinRepository } from "../ports/files-space-bin-repository.js";
import { FilesSpaceIndexRepository } from "../ports/files-space-index-repository.js";
import { ProjectSpaceRepository } from "../ports/project-space-repository.js";
import { WorkPlaces, type WorkOfThread, type WorkPlacesOfWork } from "../ports/work-places.js";

/** A place a write goes into: a name in a folder by its id, the root's for null. */
export interface IntoFolder {
  readonly filesSpaceId: string;
  readonly folderId: string | null;
  /** The name it lands at; the folder itself is judged when left out. */
  readonly name?: string;
  /** Keep both lands beside a name already there, so the place at that name doesn't hold it. */
  readonly onClash?: OnClash;
}

/** A move's or a copy's source, and where it goes. */
export interface TransferPlaces {
  readonly filesSpaceId: string;
  readonly entryId: string;
  readonly toFilesSpaceId: string;
  readonly toFolderId: string | null;
  readonly name?: string;
  readonly onClash?: OnClash;
}

/**
 * The work's places (spec §2.17, "The work's places"): where a session's writes fall, in its
 * Thread's work's places or elsewhere, read at each call, so a Project space unset or a link removed
 * leaves them from the next call on. A Thread's work is its Task or Initiative (`WorkPlaces`): its
 * Projects' Project spaces and the files and folders a user linked to it, never an Agent's link. A
 * Thread on no work, a chat's, has none, so every place is elsewhere.
 */
@Injectable()
export class FilesSpaceWorksPlaces {
  constructor(
    private readonly workPlaces: WorkPlaces,
    private readonly projectSpaces: ProjectSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly bin: FilesSpaceBinRepository,
  ) {}

  /** The session's work's places as they are now; none for a Thread on no work. */
  async ofSession(sessionId: string): Promise<readonly WorksPlace[]> {
    const work = await this.workPlaces.ofSession(sessionId);
    return work === undefined ? [] : this.placesOf(work);
  }

  /** A Task's or an Initiative's places as they are now. */
  async ofWork(work: WorkOfThread): Promise<readonly WorksPlace[]> {
    return this.placesOf(await this.workPlaces.ofWork(work));
  }

  /** Where a file or folder falls for the session: delete, or a move's or a copy's source. */
  async ofEntry(sessionId: string, filesSpaceId: string, entryId: string): Promise<WritePlaceKind> {
    const places = await this.ofSession(sessionId);
    if (places.length === 0) return "elsewhere";
    const entry = await this.index.entry(filesSpaceId, entryId);
    return placeOf(places, { filesSpaceId, entryId, pathKey: entry?.pathKey ?? null });
  }

  /** Where a write into a folder falls for the session, at `name` in it when given. */
  async ofFolder(sessionId: string, into: IntoFolder): Promise<WritePlaceKind> {
    const places = await this.ofSession(sessionId);
    if (places.length === 0) return "elsewhere";
    return placeOf(places, await this.touchedInto(into));
  }

  /**
   * Where a move or a copy falls for the session: its source, and the name it lands at in the
   * folder it goes to (its own name unless it is given one), so the stricter of them rules it.
   */
  async ofTransfer(sessionId: string, given: TransferPlaces): Promise<readonly WritePlaceKind[]> {
    const places = await this.ofSession(sessionId);
    if (places.length === 0) return ["elsewhere", "elsewhere"];
    const entry = await this.index.entry(given.filesSpaceId, given.entryId);
    const name = given.name ?? entry?.name;
    return [
      placeOf(places, {
        filesSpaceId: given.filesSpaceId,
        entryId: given.entryId,
        pathKey: entry?.pathKey ?? null,
      }),
      placeOf(
        places,
        await this.touchedInto({
          filesSpaceId: given.toFilesSpaceId,
          folderId: given.toFolderId,
          ...(name !== undefined && { name }),
          ...(given.onClash !== undefined && { onClash: given.onClash }),
        }),
      ),
    ];
  }

  /**
   * Where a restore puts something back for the session: where it was, or for a version of a file
   * the file's path now, as the bin restores it. One the bin doesn't hold is elsewhere.
   */
  async ofRestore(
    sessionId: string,
    filesSpaceId: string,
    binItemId: string,
  ): Promise<WritePlaceKind> {
    const places = await this.ofSession(sessionId);
    if (places.length === 0) return "elsewhere";
    const item = await this.bin.get(filesSpaceId, binItemId);
    if (item === undefined) return "elsewhere";
    const file =
      item.reason === "replaced" ? await this.index.entry(filesSpaceId, item.entryId) : undefined;
    const path = file?.kind === "file" ? file.path : item.wasAt;
    return placeOf(places, { filesSpaceId, entryId: item.entryId, pathKey: pathKey(path) });
  }

  private async touchedInto({
    filesSpaceId,
    folderId,
    name,
    onClash,
  }: IntoFolder): Promise<PlaceTouched> {
    const folder =
      folderId === null
        ? await this.index.root(filesSpaceId)
        : await this.index.entry(filesSpaceId, folderId);
    if (folder === undefined) {
      return { filesSpaceId, ...(folderId !== null && { entryId: folderId }), pathKey: null };
    }
    return name === undefined
      ? { filesSpaceId, entryId: folder.id, pathKey: folder.pathKey }
      : {
          filesSpaceId,
          pathKey: childKey(folder.pathKey, name),
          ...(onClash === "keep-both" && { keepsBoth: true }),
        };
  }

  private async placesOf({ projectIds, linkedEntries }: WorkPlacesOfWork): Promise<WorksPlace[]> {
    const places: WorksPlace[] = [];
    for (const projectId of projectIds) {
      const space = await this.projectSpaces.of(projectId);
      if (space === undefined) continue;
      const folder = await this.index.entry(space.filesSpaceId, space.folderEntryId);
      places.push({
        filesSpaceId: space.filesSpaceId,
        entryId: space.folderEntryId,
        pathKey: folder?.pathKey ?? null,
      });
    }
    for (const linked of linkedEntries) {
      // A move keeps the entry's id across Files spaces, so the link follows it there.
      const entry = await this.index.entryAnywhere(linked.entryId);
      places.push({
        filesSpaceId: entry?.filesSpaceId ?? linked.filesSpaceId,
        entryId: linked.entryId,
        pathKey: entry?.pathKey ?? null,
      });
    }
    return places;
  }
}
