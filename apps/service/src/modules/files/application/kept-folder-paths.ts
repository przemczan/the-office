import { Injectable } from "@nestjs/common";
import type { FilesSpace } from "../domain/files-space.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { KeptFolderGone, type KeptFolder } from "../domain/kept-folder.js";
import { pathKey, sameName } from "../domain/names.js";
import { OFFICE_FOLDER } from "../domain/office-folder.js";
import { StorageFailure } from "../domain/storage-failure.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import type { StorageStat } from "../ports/files-space-storage.js";
import type { HeldFolder } from "./files-space-files.js";
import { FilesSpaceIndex } from "./files-space-index.js";

/** A kept folder where the index holds it now. */
export interface KeptPlace {
  readonly filesSpace: FilesSpace;
  readonly folder: IndexedEntry;
}

/** A file or folder found on the storage, with its entry. */
export interface Found {
  readonly entry: IndexedEntry;
  readonly stat: StorageStat;
}

/** The storage has no kept folder where the index holds it, before a move under way is ruled out. */
export class KeptFolderNotSeen extends Error {
  constructor(readonly place: KeptPlace) {
    super(`The storage has no folder ${place.folder.path}.`);
    this.name = "KeptFolderNotSeen";
  }
}

/**
 * Finds kept folders by their ids and what is in them by paths below them, compared as the name rule
 * compares names: by the index first, whose folders are read again from the storage where it and
 * the index differ, so a file written outside The Office is found.
 */
@Injectable()
export class KeptFolderPaths {
  constructor(
    private readonly filesSpaces: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly filesSpaceIndex: FilesSpaceIndex,
  ) {}

  async locate(folderId: string): Promise<KeptFolder | undefined> {
    const place = await this.placeOrNone(folderId);
    if (place === undefined) return undefined;
    const { filesSpace, folder } = place;
    return {
      filesSpaceId: filesSpace.id,
      filesSpaceName: filesSpace.name,
      folderId: folder.id,
      name: folder.name,
      path: folder.path,
    };
  }

  /** Where it is now; throws `KeptFolderGone` when no index holds it. */
  async place(folderId: string): Promise<KeptPlace> {
    const place = await this.placeOrNone(folderId);
    if (place === undefined) throw new KeptFolderGone(folderId);
    return place;
  }

  /** The entry the index holds at a path below the folder. */
  async held(folder: IndexedEntry, path: string): Promise<IndexedEntry | undefined> {
    refuseOfficeFolder(folder, path);
    const key = folder.pathKey === "" ? pathKey(path) : `${folder.pathKey}/${pathKey(path)}`;
    const [entry] = await this.index.atKeys(folder.filesSpaceId, [key]);
    return entry;
  }

  /**
   * What is at a path below the folder, as its storage has it now; undefined when nothing is.
   * Throws `KeptFolderNotSeen` when the storage doesn't have the folder itself.
   */
  async find(held: HeldFolder, path: string): Promise<Found | undefined> {
    const known = await this.onStorage(held, await this.held(held.folder, path));
    if (known !== undefined) return known;
    const parent = await this.folderAt(held, path.split("/").slice(0, -1));
    const found =
      parent !== undefined && (await this.readAgain(held, parent))
        ? await this.onStorage(held, await this.held(held.folder, path))
        : undefined;
    if (found === undefined) await this.refuseNotSeen(held);
    return found;
  }

  /** Reads a folder again from the storage into the index; false when the storage doesn't have it. */
  async readAgain({ filesSpace, storage }: HeldFolder, folder: IndexedEntry): Promise<boolean> {
    try {
      await this.filesSpaceIndex.afterChange(filesSpace, storage, [folder.id]);
      return true;
    } catch (error) {
      if (error instanceof StorageFailure && error.kind === "not-found") return false;
      throw error;
    }
  }

  async refuseNotSeen({ filesSpace, storage, folder }: HeldFolder): Promise<void> {
    if ((await storage.stat(folder.path))?.kind === "folder") return;
    throw new KeptFolderNotSeen({ filesSpace, folder });
  }

  private async placeOrNone(folderId: string): Promise<KeptPlace | undefined> {
    const folder = await this.index.entryAnywhere(folderId);
    if (folder?.kind !== "folder") return undefined;
    const filesSpace = await this.filesSpaces.get(folder.filesSpaceId);
    return filesSpace && { filesSpace, folder };
  }

  private async folderAt(
    held: HeldFolder,
    names: readonly string[],
  ): Promise<IndexedEntry | undefined> {
    if (names.length === 0) return held.folder;
    const path = names.join("/");
    const known = await this.held(held.folder, path);
    if (known?.kind === "folder") return known;
    const parent = await this.folderAt(held, names.slice(0, -1));
    if (parent === undefined || !(await this.readAgain(held, parent))) return undefined;
    const read = await this.held(held.folder, path);
    return read?.kind === "folder" ? read : undefined;
  }

  private async onStorage(
    { storage }: HeldFolder,
    entry: IndexedEntry | undefined,
  ): Promise<Found | undefined> {
    if (entry === undefined) return undefined;
    const stat = await storage.stat(entry.path);
    return stat?.kind === entry.kind ? { entry, stat } : undefined;
  }
}

/** The Office's own folder is out of reach, were a kept folder a Files space's root. */
function refuseOfficeFolder(folder: IndexedEntry, path: string): void {
  if (folder.path === "" && sameName(path.split("/")[0] ?? "", OFFICE_FOLDER)) {
    throw new FilesSpaceRefused([`"${OFFICE_FOLDER}" is The Office's own folder.`]);
  }
}
