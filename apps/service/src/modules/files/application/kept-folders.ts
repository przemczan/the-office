import type { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import type { FilesSpace } from "../domain/files-space.js";
import type { MadeBy } from "../domain/files-space-events.js";
import {
  FilesSpaceChangedSinceRead,
  FilesSpaceFileTooLarge,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  KeptPathRefused,
  KeptReadTooLong,
} from "../domain/files-space-refused.js";
import {
  KeptFolderGone,
  type FilesSpacePath,
  type KeptEntriesPage,
  type KeptEntry,
  type KeptFileRead,
  type KeptFolder,
  type KeptFolderMoved,
  type KeptFolderSize,
  type LeftBehind,
} from "../domain/kept-folder.js";
import { hasKeptFolderName, keptFolderName, keptPath } from "../domain/kept-names.js";
import { pathKey, pathRefusals } from "../domain/names.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { readableSize } from "../domain/upload.js";
import { FilesSpaceBinRepository } from "../ports/files-space-bin-repository.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceSettingsStore } from "../ports/files-space-settings-store.js";
import { refuseUnmounted } from "./connection-check.js";
import { FilesSpaceBin } from "./files-space-bin.js";
import { FilesSpaceFiles, type HeldFolder } from "./files-space-files.js";
import { FilesSpaceIndex } from "./files-space-index.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { FilesSpaceTransfers } from "./files-space-transfers.js";
import { childPath, FilesSpaceWrites } from "./files-space-writes.js";
import { FilesSpaces } from "./files-spaces.js";
import { KeptFolderMoves, type KeptFolderMove } from "./kept-folder-moves.js";
import {
  KeptFolderNotSeen,
  KeptFolderPaths,
  type Found,
  type KeptPlace,
} from "./kept-folder-paths.js";

export type { KeptFolderMove } from "./kept-folder-moves.js";

/** A new name for a kept folder, and what is told as it gets it. */
export interface KeptFolderRename extends Pick<KeptFolderMove, "folderId" | "landing"> {
  readonly name: string;
}

/** The folder went elsewhere between its place being read and its paths being held. */
class KeptFolderMovedMeanwhile extends Error {}

/**
 * The folders another module keeps files in (spec §2.19.1, "Files"): each reached by its id, and by
 * paths below it that never leave it, through the same write gate, bin and index as a user's click.
 * The writes in one kept folder run one at a time.
 *
 * Every call throws `KeptFolderGone` when the folder itself isn't there, `KeptPathRefused` for a
 * path the name rule refuses, and the Files spaces' other errors as they are. One its storage
 * doesn't have keeps its place in the index, so it works again once it is brought back.
 */
@Injectable()
export class KeptFolders {
  /** The folders in the index that their storage didn't have as they were last looked for. */
  private readonly notThere = new Set<string>();

  constructor(
    private readonly paths: KeptFolderPaths,
    private readonly moves: KeptFolderMoves,
    private readonly writes: FilesSpaceWrites,
    private readonly storages: FilesSpaceStorages,
    private readonly index: FilesSpaceIndexRepository,
    private readonly filesSpaceIndex: FilesSpaceIndex,
    private readonly files: FilesSpaceFiles,
    private readonly transfers: FilesSpaceTransfers,
    private readonly bin: FilesSpaceBin,
    private readonly binItems: FilesSpaceBinRepository,
    private readonly settings: FilesSpaceSettingsStore,
    private readonly filesSpaces: FilesSpaces,
  ) {}

  /** Where the index has it now, in whichever Files space; undefined when it is in no index. */
  locate(folderId: string): Promise<KeptFolder | undefined> {
    return this.paths.locate(folderId);
  }

  /** Looks for the folder on its storage: true when it, or its place in the index, is gone. */
  async isGone(folderId: string): Promise<boolean> {
    try {
      await this.reading(folderId, (held) => this.paths.refuseNotSeen(held));
      return false;
    } catch (error) {
      if (error instanceof KeptFolderGone) return true;
      throw error;
    }
  }

  /**
   * Whether it is known to be gone, to show: only one that wasn't there as it was last looked for is
   * looked for again, and while its storage doesn't answer it isn't called gone.
   */
  async isKnownGone(folderId: string): Promise<boolean> {
    if (!this.notThere.has(folderId)) return (await this.paths.locate(folderId)) === undefined;
    try {
      return await this.isGone(folderId);
    } catch (error) {
      if (error instanceof StorageFailure) return false;
      throw error;
    }
  }

  /** Makes a folder named `name`, what the name rule refuses in it as "-"; Keep both onto a taken name. */
  async make(
    place: { readonly filesSpaceId: string; readonly folderId: string },
    name: string,
    madeBy: MadeBy,
  ): Promise<KeptFolder> {
    const made = await this.files.makeFolder(
      { ...place, name: keptFolderName(name), onClash: "keep-both" },
      madeBy,
    );
    if (made === null) throw new Error("Keep both skipped a folder.");
    return this.located(made.id);
  }

  /**
   * Renames it in its folder, by the rules of `make`; nothing to do when it already has the name,
   * numbered or not. A storage may rename by copying, so it ends as `moveWhole` does, and
   * `settleMove` ends one The Office stopped in.
   */
  async rename(
    { folderId, name, landing }: KeptFolderRename,
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    const { folder } = await this.paths.place(folderId);
    const wanted = keptFolderName(name);
    return hasKeptFolderName(folder.name, wanted)
      ? { state: "moved", folder: await this.located(folderId), leftBehind: null }
      : this.moves.rename(folderId, wanted, landing, madeBy);
  }

  async size(folderId: string): Promise<KeptFolderSize> {
    const { filesSpace, folder } = await this.placeUnlessGone(folderId);
    await this.readNeverRead(filesSpace, folder);
    const [totals, binBytes] = await Promise.all([
      this.index.totalsBelow(filesSpace.id, folder.id),
      this.binItems.bytesBelow(filesSpace.id, folder.path),
    ]);
    return { ...totals, binBytes };
  }

  /** The file or folder at a path as the index holds it. */
  async entry(folderId: string, path: string): Promise<KeptEntry | undefined> {
    const kept = keptPath(path);
    const { folder } = await this.placeUnlessGone(folderId);
    const entry = await this.paths.held(folder, kept);
    return entry && keptEntryOf(folder, entry);
  }

  /** A page of a folder, "" for the kept folder itself; null when there is no folder at the path. */
  async list(
    folderId: string,
    path: string,
    after: string | undefined,
  ): Promise<KeptEntriesPage | null> {
    const kept = path === "" ? "" : keptPath(path);
    const listed = await this.reading(folderId, (held) =>
      after === undefined ? this.folderReadAgain(held, kept) : this.folderHeld(held, kept),
    );
    if (listed === null) return null;
    const { folder, at } = listed;
    const page = await this.filesSpaceIndex.heldPage(at.filesSpaceId, at.id, after);
    return { entries: page.entries.map((entry) => keptEntryOf(folder, entry)), next: page.next };
  }

  /**
   * Reads a file, at most `limit` bytes of it, else `KeptReadTooLong`; null when there is no file at
   * the path. A range past the file's end answers what there is.
   */
  async read(
    folderId: string,
    path: string,
    range: { readonly from: number; readonly to: number | undefined; readonly limit: number },
  ): Promise<KeptFileRead | null> {
    const kept = keptPath(path);
    return this.reading(folderId, async (held) => {
      const found = await this.paths.find(held, kept);
      if (found?.stat.kind !== "file") return null;
      const { size, changeTag } = found.stat;
      const start = Math.min(Math.max(range.from, 0), size);
      const end = Math.max(Math.min(range.to ?? size, size), start);
      if (end - start > range.limit) throw new KeptReadTooLong(range.limit);
      const bytes =
        end === start
          ? new Uint8Array()
          : await bytesOf(await held.storage.read(found.entry.path, { start, end: end - 1 }));
      return { bytes, size, changeTag: changeTag ?? "" };
    });
  }

  /**
   * Writes a file whole, making the folders missing above it. With a null change tag nothing may be
   * there (`FilesSpaceNameTaken`); with one, the file must still be there with that tag
   * (`FilesSpaceChangedSinceRead`), and its earlier copy goes to the bin. Refused over the Upload size limit.
   */
  async write(
    folderId: string,
    path: string,
    content: Uint8Array,
    changeTag: string | null,
    madeBy: MadeBy,
  ): Promise<{ readonly changeTag: string }> {
    const kept = keptPath(path);
    await this.refuseTooLarge(kept, content.length);
    return this.writing(folderId, [kept], madeBy, async (held) => {
      if (changeTag !== null) {
        const found = await this.paths.find(held, kept);
        if (found?.stat.kind !== "file") {
          throw new FilesSpaceChangedSinceRead(held.filesSpace.name, pathIn(held, kept), null);
        }
        refuseChanged(held, found, changeTag);
      }
      const { folder, name } = await this.madeAbove(held, kept, madeBy);
      const entry = await this.files.putHeld(
        { ...held, folder },
        { name, content, changeTag: changeTag ?? undefined, onClash: "ask" },
        madeBy,
      );
      return { changeTag: entry?.changeTag ?? "" };
    });
  }

  /** Makes a folder with those missing above it; nothing to do when it is there. */
  async makeFolder(folderId: string, path: string, madeBy: MadeBy): Promise<void> {
    const kept = keptPath(path);
    await this.writing(folderId, [kept], madeBy, async (held) => {
      const found = await this.paths.find(held, kept);
      if (found?.stat.kind === "folder") return;
      if (found !== undefined) {
        throw new FilesSpaceNameTaken(held.filesSpace.name, found.entry.path);
      }
      await this.madeDown(held, kept.split("/"), madeBy);
    });
  }

  /**
   * Moves a file or folder within the kept folder, making the folders missing above where it goes,
   * and never replacing (`FilesSpaceNameTaken`). A file needs its change tag. `FilesSpaceNotFound`
   * when nothing is at `path`.
   */
  async move(
    folderId: string,
    path: string,
    toPath: string,
    changeTag: string | null,
    madeBy: MadeBy,
  ): Promise<{ readonly changeTag: string | null }> {
    const from = keptPath(path);
    const to = keptPath(toPath);
    if (pathKey(to).startsWith(`${pathKey(from)}/`)) {
      throw new KeptPathRefused([`${from} can't go into itself or a folder below it.`]);
    }
    return this.writing(folderId, [from, to], madeBy, async (held) => {
      const { filesSpace, storage } = held;
      const found = await this.paths.find(held, from);
      if (found === undefined) {
        throw FilesSpaceNotFound.entry(filesSpace.name, pathIn(held, from));
      }
      refuseChanged(held, found, changeTag);
      const { entry, stat } = found;
      const { folder: toFolder, name } = await this.madeAbove(held, to, madeBy);
      const isThereAlready = entry.parentId === toFolder.id && entry.name === name;
      if (isThereAlready || entry.parentId === null) return { changeTag: stat.changeTag };
      const moved = await this.transfers.moveHeld(
        storage,
        {
          from: filesSpace,
          to: filesSpace,
          entry,
          parentId: entry.parentId,
          toFolder,
          name,
          transferId: undefined,
        },
        { onClash: "ask" },
        madeBy,
      );
      return { changeTag: moved?.changeTag ?? null };
    });
  }

  /** Sends a file or folder to the bin; a file needs its change tag. False when nothing was there. */
  async delete(
    folderId: string,
    path: string,
    changeTag: string | null,
    madeBy: MadeBy,
  ): Promise<boolean> {
    const kept = keptPath(path);
    return this.writing(folderId, [kept], madeBy, async (held) => {
      const found = await this.paths.find(held, kept);
      if (found === undefined) return false;
      refuseChanged(held, found, changeTag);
      const { item, folderId: wasIn } = await this.bin.sendHeld(
        held.filesSpace,
        held.storage,
        found.entry.id,
        changeTag ?? undefined,
        madeBy,
      );
      await this.bin.recordDeleted(item, wasIn, madeBy);
      return true;
    });
  }

  /**
   * Moves the kept folder itself into another folder, here or in another Files space, under its own
   * name or a free one, keeping its id: copied, checked, placed under its id at the new place, and
   * only then deleted at the source, so it is whole in one place at any moment. Never throws for a
   * storage's failure: it answers how the move ended.
   */
  moveWhole(move: KeptFolderMove, madeBy: MadeBy): Promise<KeptFolderMoved> {
    return this.moves.moveWhole(move, madeBy);
  }

  /** Ends a `moveWhole` The Office stopped in, from the places its `landing` was told. */
  settleMove(
    folderId: string,
    from: FilesSpacePath,
    to: FilesSpacePath,
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    return this.moves.settleMove(folderId, from, to, madeBy);
  }

  /** Sends what a move left at a path to the bin; null once it is gone, else why it still isn't. */
  removeLeftBehind(left: FilesSpacePath, madeBy: MadeBy): Promise<LeftBehind | null> {
    return this.moves.removeLeftBehind(left, madeBy);
  }

  /** Asks each Files space's storage now, and throws the error of the first that doesn't answer. */
  async refuseUnlessAnswering(filesSpaceIds: readonly string[]): Promise<void> {
    for (const id of new Set(filesSpaceIds)) await this.filesSpaces.tryAgain(id);
  }

  private async located(folderId: string): Promise<KeptFolder> {
    const folder = await this.paths.locate(folderId);
    if (folder === undefined) throw new KeptFolderGone(folderId);
    return folder;
  }

  /** Where the index has it, for a call that asks its storage nothing. */
  private async placeUnlessGone(folderId: string): Promise<KeptPlace> {
    if (await this.isKnownGone(folderId)) throw new KeptFolderGone(folderId);
    return this.paths.place(folderId);
  }

  /** Runs `work` on the kept folder where it is now, with its storage open. */
  private async reading<Result>(
    folderId: string,
    work: (held: HeldFolder) => Promise<Result>,
  ): Promise<Result> {
    for (;;) {
      const { filesSpace, folder } = await this.paths.place(folderId);
      try {
        const result = await this.storages.withStorage(filesSpace, (storage) =>
          work({ filesSpace, storage, folder }),
        );
        this.notThere.delete(folderId);
        return result;
      } catch (error) {
        if (!(error instanceof KeptFolderNotSeen)) throw error;
        await this.refuseGone(error.place);
      }
    }
  }

  /**
   * Looks again for a folder its storage didn't have, once no move or rename of it is under way:
   * throws `KeptFolderGone`, or returns when it is there or elsewhere. It keeps its place in the
   * index, by which it is found again once it is brought back.
   */
  private async refuseGone({ filesSpace, folder }: KeptPlace): Promise<void> {
    const gone = await this.writes.readHolding(
      { filesSpace, paths: [folder.path] },
      async (storage) => {
        const now = await this.index.entryAnywhere(folder.id);
        if (now === undefined) return true;
        if (!isSamePlace(now, folder)) return false;
        if ((await storage.stat(folder.path))?.kind === "folder") return false;
        await refuseUnmounted(filesSpace, storage);
        return true;
      },
    );
    if (!gone) return;
    this.notThere.add(folder.id);
    throw new KeptFolderGone(folder.id);
  }

  /**
   * Runs `work` as one gated write, holding the kept folder and every path from it down to `paths`,
   * so two writes never make one missing folder twice, and no rename of the folder runs meanwhile.
   */
  private async writing<Result>(
    folderId: string,
    paths: readonly string[],
    madeBy: MadeBy,
    work: (held: HeldFolder) => Promise<Result>,
  ): Promise<Result> {
    for (;;) {
      const { filesSpace, folder } = await this.paths.place(folderId);
      for (const path of paths) refuseBadPath(folder, path);
      const held = [folder.path, ...paths.flatMap((path) => pathsDown(folder, path))];
      try {
        return await this.writes.write({ filesSpace, paths: held }, madeBy, async (storage) => {
          const now = await this.index.entryAnywhere(folderId);
          if (now === undefined) throw new KeptFolderGone(folderId);
          if (!isSamePlace(now, folder)) throw new KeptFolderMovedMeanwhile();
          await this.paths.refuseNotSeen({ filesSpace, storage, folder });
          this.notThere.delete(folderId);
          return work({ filesSpace, storage, folder: now });
        });
      } catch (error) {
        if (error instanceof KeptFolderMovedMeanwhile) continue;
        if (!(error instanceof KeptFolderNotSeen)) throw error;
        await this.refuseGone(error.place);
      }
    }
  }

  private async folderReadAgain(held: HeldFolder, path: string) {
    const at = path === "" ? held.folder : (await this.paths.find(held, path))?.entry;
    if (at?.kind !== "folder") return null;
    if (await this.paths.readAgain(held, at)) return { folder: held.folder, at };
    await this.paths.refuseNotSeen(held);
    return null;
  }

  /** For a later page: the storage is asked for the kept folder alone, so one that doesn't answer is told of. */
  private async folderHeld(held: HeldFolder, path: string) {
    const { folder } = held;
    await this.paths.refuseNotSeen(held);
    const at = path === "" ? folder : await this.paths.held(folder, path);
    return at?.kind === "folder" ? { folder, at } : null;
  }

  /** The folder a path is in, made with those missing above it, and the path's own name. */
  private async madeAbove(
    held: HeldFolder,
    path: string,
    madeBy: MadeBy,
  ): Promise<{ readonly folder: IndexedEntry; readonly name: string }> {
    const names = path.split("/");
    const folder = await this.madeDown(held, names.slice(0, -1), madeBy);
    return { folder, name: names.at(-1) ?? "" };
  }

  private async madeDown(
    { filesSpace, storage, folder }: HeldFolder,
    names: readonly string[],
    madeBy: MadeBy,
  ): Promise<IndexedEntry> {
    const down = await this.writes.foldersDown(filesSpace, storage, folder, names);
    for (const made of down.made) await this.files.recordMade(filesSpace, made, madeBy);
    return down.folder;
  }

  private async refuseTooLarge(path: string, size: number): Promise<void> {
    const { uploadSizeLimit } = await this.settings.read();
    if (size <= uploadSizeLimit) return;
    throw new FilesSpaceFileTooLarge(
      `${path} is ${readableSize(size)}, over the Upload size limit of ${readableSize(uploadSizeLimit)}.`,
    );
  }

  /**
   * Reads the folders that hold nothing in the index from the storage: one written outside The
   * Office is in the index as its parent is read, with nothing below it until it is read itself.
   * While the storage doesn't answer, the index is all there is to count.
   */
  private async readNeverRead(filesSpace: FilesSpace, folder: IndexedEntry): Promise<void> {
    if (filesSpace.unreachable !== null) return;
    const empty = await this.index.emptyFolders(filesSpace.id, folder.id);
    if (empty.length === 0) return;
    try {
      await this.storages.withStorage(filesSpace, (storage) =>
        this.readDeep({ filesSpace, storage, folder }, empty),
      );
    } catch (error) {
      if (!(error instanceof StorageFailure)) throw error;
    }
  }

  private async readDeep(held: HeldFolder, folderIds: readonly string[]): Promise<void> {
    const toRead = [...folderIds];
    for (let id = toRead.shift(); id !== undefined; id = toRead.shift()) {
      const folder = await this.index.entry(held.filesSpace.id, id);
      if (folder === undefined || !(await this.paths.readAgain(held, folder))) continue;
      const children = await this.index.children(held.filesSpace.id, id);
      toRead.push(...children.filter(({ kind }) => kind === "folder").map((child) => child.id));
    }
  }
}

/** Refuses a change of a file whose change tag isn't the one given; a folder needs none. */
function refuseChanged(
  { filesSpace }: HeldFolder,
  { entry, stat }: Found,
  changeTag: string | null,
): void {
  if (stat.kind !== "file" || stat.changeTag === changeTag) return;
  throw new FilesSpaceChangedSinceRead(filesSpace.name, entry.path, stat.modifiedAt);
}

/** Refuses a path too long from the root, or in The Office's own folder, before anything is made. */
function refuseBadPath(folder: IndexedEntry, path: string): void {
  const refusals = pathRefusals(childPath(folder.path, path));
  if (refusals.length > 0) throw new KeptPathRefused(refusals);
}

function isSamePlace(one: IndexedEntry, other: IndexedEntry): boolean {
  return one.filesSpaceId === other.filesSpaceId && one.path === other.path;
}

function pathIn({ folder }: HeldFolder, path: string): string {
  return childPath(folder.path, path);
}

/** Each path from below the folder down to `path`, from the Files space's root. */
function pathsDown(folder: IndexedEntry, path: string): string[] {
  const names = path.split("/");
  return names.map((_, at) => childPath(folder.path, names.slice(0, at + 1).join("/")));
}

function keptEntryOf(folder: IndexedEntry, entry: IndexedEntry): KeptEntry {
  return {
    entryId: entry.id,
    path: folder.path === "" ? entry.path : entry.path.slice(folder.path.length + 1),
    name: entry.name,
    kind: entry.kind,
    size: entry.size,
    modifiedAt: entry.modifiedAt,
    changeTag: entry.changeTag,
  };
}

async function bytesOf(stream: Readable): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}
