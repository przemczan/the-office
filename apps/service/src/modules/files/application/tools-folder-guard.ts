import { Injectable } from "@nestjs/common";
import type { BinItem } from "../domain/bin-item.js";
import type { FilesSpace } from "../domain/files-space.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { pathKey } from "../domain/names.js";
import { isAtOrBelow, keysOverlap } from "../domain/project-space.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { ProjectNames } from "../ports/project-names.js";
import { ProjectSpaceRepository } from "../ports/project-space-repository.js";
import { ToolsFolderRepository } from "../ports/tools-folder-repository.js";
import { KeptFolderHolders } from "./kept-folder-holders.js";

/** Where a folder that a change moves or restores goes. */
export interface FolderLanding {
  readonly filesSpaceId: string;
  readonly path: string;
}

/** The key a set folder gets by going along with the folder changed; undefined when it stays. */
type KeyGoing = (folderId: string, held: IndexedEntry | undefined) => string | undefined;

interface PlaceAfter {
  readonly filesSpaceId: string;
  readonly pathKey: string;
  readonly goes: boolean;
}

/**
 * Keeps the tools' folder whole and apart from every Project space (spec §2.17, "The tools'
 * folder"): it is never deleted while it is set, and no move or restore puts it and a Project space
 * one inside the other. Nor does one put it, or a folder another module keeps files in, into such a
 * folder, whose tool would reach what is in it (spec §2.19.1, "Files"). Two folders going together
 * keep how they lie, so they aren't judged.
 */
@Injectable()
export class ToolsFolderGuard {
  constructor(
    private readonly toolsFolders: ToolsFolderRepository,
    private readonly projectSpaces: ProjectSpaceRepository,
    private readonly projectNames: ProjectNames,
    private readonly index: FilesSpaceIndexRepository,
    private readonly keptFolders: KeptFolderHolders,
  ) {}

  /** Refuses deleting the tools' folder, or a folder above it. */
  async refuseDeleting(filesSpace: FilesSpace, folder: IndexedEntry): Promise<void> {
    if (folder.kind !== "folder") return;
    const setting = await this.toolsFolders.current();
    if (setting?.filesSpaceId !== filesSpace.id) return;
    const held = await this.index.entry(filesSpace.id, setting.folderEntryId);
    if (held === undefined || !isAtOrBelow(held.pathKey, folder.pathKey)) return;
    const place = [filesSpace.name, ...held.path.split("/")].join(" › ");
    throw new FilesSpaceRefused([
      `${place} holds the tools' files. Choose another folder in Settings › Tool shelf first.`,
    ]);
  }

  /** Refuses moving a folder where the tools' folder and a Project space, or tools' own folders, would nest. */
  refuseMove(folder: IndexedEntry, to: FolderLanding): Promise<void> {
    const key = pathKey(to.path);
    return this.refuseLanding(to, (_id, held) =>
      held?.filesSpaceId === folder.filesSpaceId && isAtOrBelow(held.pathKey, folder.pathKey)
        ? key + held.pathKey.slice(folder.pathKey.length)
        : undefined,
    );
  }

  /** Refuses restoring a deleted folder where `refuseMove` would refuse moving it. */
  refuseRestore(item: BinItem, to: FolderLanding): Promise<void> {
    const keys = new Map(
      item.entriesBelow.map(({ id, path }) => [id, pathKey(`${to.path}/${path}`)]),
    );
    keys.set(item.entryId, pathKey(to.path));
    return this.refuseLanding(to, (id) => keys.get(id));
  }

  private async refuseLanding(to: FolderLanding, keyGoing: KeyGoing): Promise<void> {
    await this.refuseNesting(to.filesSpaceId, keyGoing);
    await this.refuseIntoKeptFolder(to, keyGoing);
  }

  /** The folder lands where nothing is, so only what goes with it can come to lie in a kept folder. */
  private async refuseIntoKeptFolder(to: FolderLanding, keyGoing: KeyGoing): Promise<void> {
    const keptIds = await this.keptFolders.folderIds();
    if (keptIds.length === 0) return;
    const setting = await this.toolsFolders.current();
    const folderIds = setting === undefined ? keptIds : [setting.folderEntryId, ...keptIds];
    const held = new Map(
      (await this.index.entriesAnywhere(folderIds)).map((entry) => [entry.id, entry]),
    );
    const goes = (id: string) => keyGoing(id, held.get(id)) !== undefined;
    if (!folderIds.some(goes)) return;
    const landingKey = pathKey(to.path);
    const outer = keptIds
      .filter((id) => !goes(id))
      .map((id) => held.get(id))
      .find(
        (kept) => kept?.filesSpaceId === to.filesSpaceId && isAtOrBelow(landingKey, kept.pathKey),
      );
    if (outer === undefined) return;
    throw new FilesSpaceRefused([
      `Not done: ${outer.path} is a tool's own folder, so the tools' folder and other tools' folders can't be in it.`,
    ]);
  }

  private async refuseNesting(toFilesSpaceId: string, keyGoing: KeyGoing): Promise<void> {
    const setting = await this.toolsFolders.current();
    if (setting === undefined) return;
    const spaces = await this.projectSpaces.all();
    const folderIds = [setting, ...spaces].map(({ folderEntryId }) => folderEntryId);
    const held = new Map(
      (await this.index.entriesAnywhere(folderIds)).map((entry) => [entry.id, entry]),
    );
    const placeAfter = (folderId: string): PlaceAfter | undefined => {
      const now = held.get(folderId);
      const key = keyGoing(folderId, now);
      if (key !== undefined) return { filesSpaceId: toFilesSpaceId, pathKey: key, goes: true };
      return now && { filesSpaceId: now.filesSpaceId, pathKey: now.pathKey, goes: false };
    };
    const tools = placeAfter(setting.folderEntryId);
    if (tools === undefined) return;
    const nested = spaces.find(({ folderEntryId }) => {
      const space = placeAfter(folderEntryId);
      return (
        space !== undefined &&
        space.goes !== tools.goes &&
        space.filesSpaceId === tools.filesSpaceId &&
        keysOverlap(space.pathKey, tools.pathKey)
      );
    });
    if (nested === undefined) return;
    const [project] = await this.projectNames.namesOf([nested.projectId]);
    throw new FilesSpaceRefused([
      `Not done: the tools' folder and ${project?.name ?? nested.projectId}'s Project space can't be one inside the other.`,
    ]);
  }
}
