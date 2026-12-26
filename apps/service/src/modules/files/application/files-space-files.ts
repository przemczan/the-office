import { Injectable } from "@nestjs/common";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceFileWritten,
  FilesSpaceFolderMade,
  type MadeBy,
} from "../domain/files-space-events.js";
import type { OnClash } from "../domain/files-space-records.js";
import { storedName } from "../domain/names.js";
import type { IndexedEntry } from "../ports/files-space-index-repository.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { childPath, FilesSpaceWrites } from "./files-space-writes.js";

/** A new folder, in a folder by its id (null for the root). */
export interface NewFolderGiven {
  readonly filesSpaceId: string;
  readonly folderId: string | null;
  readonly name: string;
  readonly onClash: OnClash;
}

/** A text file written whole, over the file there when `changeTag` names what its writer read. */
export interface FileWrittenGiven {
  readonly filesSpaceId: string;
  readonly folderId: string | null;
  readonly name: string;
  readonly content: string;
  readonly changeTag?: string;
  readonly onClash: OnClash;
}

/** A folder with its Files space's storage open, inside a write or a read of it. */
export interface HeldFolder {
  readonly filesSpace: FilesSpace;
  readonly storage: FilesSpaceStorage;
  readonly folder: IndexedEntry;
}

/** A file to write whole into a folder held. */
export interface FilePut {
  readonly name: string;
  readonly content: Uint8Array;
  readonly changeTag: string | undefined;
  readonly onClash: OnClash;
}

/**
 * New folders and files written whole (spec §2.17, "Folders and files", "Versions"), through the
 * write gate; each answers the entry made, or null when skipped onto a name already there.
 */
@Injectable()
export class FilesSpaceFiles {
  constructor(private readonly writes: FilesSpaceWrites) {}

  /**
   * Makes a folder. A name already there follows `onClash`; Replace never takes a folder's place,
   * so it is answered as Keep both.
   */
  async makeFolder(given: NewFolderGiven, madeBy: MadeBy): Promise<IndexedEntry | null> {
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const folder = await this.writes.folderOf(filesSpace, given.folderId);
    const path = childPath(folder.path, storedName(given.name));
    return this.writes.write({ filesSpace, paths: [path] }, madeBy, async (storage) => {
      const landing = await this.writes.landing(
        filesSpace,
        storage,
        folder.path,
        given.name,
        given.onClash,
        "folder",
      );
      if (landing.kind === "skip") return null;
      const { folder: made } = await this.writes.foldersDown(filesSpace, storage, folder, [
        landing.name,
      ]);
      await this.recordMade(filesSpace, made, madeBy);
      return made;
    });
  }

  /**
   * Writes a text file whole. With a change tag it writes over the file there whatever `onClash`
   * says, refused when the file changed since its writer read it; the earlier copy goes to the bin
   * as a version and the file keeps its id. Without one, a name already there follows `onClash`.
   */
  async writeFile(given: FileWrittenGiven, madeBy: MadeBy): Promise<IndexedEntry | null> {
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const folder = await this.writes.folderOf(filesSpace, given.folderId);
    const path = childPath(folder.path, storedName(given.name));
    const content = new TextEncoder().encode(given.content);
    return this.writes.write({ filesSpace, paths: [path] }, madeBy, (storage) =>
      this.putHeld(
        { filesSpace, storage, folder },
        { name: given.name, content, changeTag: given.changeTag, onClash: given.onClash },
        madeBy,
      ),
    );
  }

  /** Writes a file whole as `writeFile` says, for a caller inside a write that holds its path. */
  async putHeld(
    { filesSpace, storage, folder }: HeldFolder,
    given: FilePut,
    madeBy: MadeBy,
  ): Promise<IndexedEntry | null> {
    const landing = await this.writes.landing(
      filesSpace,
      storage,
      folder.path,
      given.name,
      given.changeTag === undefined ? given.onClash : "replace",
      "file",
    );
    if (landing.kind === "skip") return null;
    if (landing.kind === "replace") {
      await this.writes.checkChangeTag(filesSpace, storage, landing.replacedPath, given.changeTag);
    }
    const { entry, replaced } = await this.writes.landFile(
      filesSpace,
      storage,
      folder,
      landing,
      madeBy,
      () => this.writes.writeWhole(storage, landing.path, given.content),
    );
    await this.writes.recorded(
      {
        change: "write",
        entryId: entry.id,
        path: entry.path,
        toPath: null,
        detail: { folderId: entry.parentId, ...(replaced && { replaced }) },
      },
      new FilesSpaceFileWritten(filesSpace.id, entry.id, entry.path, replaced, madeBy),
    );
    return entry;
  }

  /** Records a folder made in History, then publishes it. */
  recordMade(filesSpace: FilesSpace, made: IndexedEntry, madeBy: MadeBy): Promise<void> {
    return this.writes.recorded(
      {
        change: "new-folder",
        entryId: made.id,
        path: made.path,
        toPath: null,
        detail: { folderId: made.parentId },
      },
      new FilesSpaceFolderMade(filesSpace.id, made.id, made.path, madeBy),
    );
  }
}
