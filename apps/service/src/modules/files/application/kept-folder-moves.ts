import { Injectable, Logger } from "@nestjs/common";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceEntryMoved,
  FilesSpaceEntryRenamed,
  type MadeBy,
} from "../domain/files-space-events.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import {
  KeptFolderGone,
  type FilesSpacePath,
  type KeptFolderMoved,
  type LeftBehind,
} from "../domain/kept-folder.js";
import { pathKey, storedName } from "../domain/names.js";
import { StorageFailure } from "../domain/storage-failure.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { refuseUnmounted } from "./connection-check.js";
import { copyAcross, StorageFailuresAs, type CopyProgress } from "./copy-across.js";
import {
  copyItems,
  itemsBelow,
  refuseBadNamesBelow,
  type ItemBelow,
} from "./copy-folder-across.js";
import { FilesSpaceBin } from "./files-space-bin.js";
import { FilesSpaceIndex, listWhole } from "./files-space-index.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { FilesSpaceTransfers } from "./files-space-transfers.js";
import { childPath, FilesSpaceWrites, parentPath } from "./files-space-writes.js";
import { KeptFolderPaths } from "./kept-folder-paths.js";
import { ToolsFolderGuard } from "./tools-folder-guard.js";

/** Where a kept folder is moved to, and what is told as it goes. */
export interface KeptFolderMove {
  readonly folderId: string;
  readonly toFilesSpaceId: string;
  readonly toFolderId: string;
  /** Awaited before anything is written, so a restart can settle the move. */
  readonly landing: (from: FilesSpacePath, to: FilesSpacePath) => Promise<void>;
  /** Ends the copy between two files; the folder then stays where it was. */
  readonly signal: AbortSignal;
}

/** A move within one Files space; the folder keeps its name when `name` is left out. */
interface MoveWithin extends Pick<KeptFolderMove, "landing" | "signal"> {
  readonly toFolderId: string | null;
  readonly name?: string;
}

/** A move between two Files spaces, as read from the index. */
interface MoveAcross {
  readonly folder: IndexedEntry;
  readonly from: FilesSpace;
  readonly to: FilesSpace;
  readonly toFolder: IndexedEntry;
  readonly move: KeptFolderMove;
}

/** What a copy leaves as it ends: where it landed, and what of it couldn't be removed. */
interface CopyOutcome {
  landed?: FilesSpacePath;
  leftBehind: LeftBehind | null;
}

/** How a folder lies at the two ends of a move within one storage that didn't end as it should. */
type LyingAt = "source" | "both" | "landing" | "neither";

const NO_PROGRESS: CopyProgress = {
  bytesDone: () => Promise.resolve(),
  fileDone: () => Promise.resolve(),
};

/**
 * Moves a kept folder whole (spec §2.19.1, "Choosing another tools' folder"), so that it is whole
 * where the index holds it at any moment: between two Files spaces it is copied and checked, then
 * placed under its id at the new place, and only then deleted at the source. Within one Files space
 * the storage moves it; after a failure there nothing is deleted, as a storage that moves by copying
 * may hold the only copy at either end.
 */
@Injectable()
export class KeptFolderMoves {
  private readonly logger = new Logger(KeptFolderMoves.name);

  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly storages: FilesSpaceStorages,
    private readonly index: FilesSpaceIndexRepository,
    private readonly filesSpaceIndex: FilesSpaceIndex,
    private readonly paths: KeptFolderPaths,
    private readonly transfers: FilesSpaceTransfers,
    private readonly bin: FilesSpaceBin,
    private readonly guard: ToolsFolderGuard,
  ) {}

  async moveWhole(move: KeptFolderMove, madeBy: MadeBy): Promise<KeptFolderMoved> {
    const { filesSpace: from, folder } = await this.paths.place(move.folderId);
    let to: FilesSpace;
    let toFolder: IndexedEntry;
    try {
      to = await this.writes.filesSpaceOf(move.toFilesSpaceId);
      toFolder = await this.writes.folderOf(to, move.toFolderId);
    } catch (error) {
      return this.stayed(error, null);
    }
    if (folder.parentId === toFolder.id) return this.moved(folder.id, null);
    return from.id === to.id
      ? this.within(from, folder, move, madeBy)
      : this.across({ folder, from, to, toFolder, move }, madeBy);
  }

  /** Renames it where it is, as a move within its Files space: a storage may do it by copying. */
  async rename(
    folderId: string,
    name: string,
    landing: KeptFolderMove["landing"],
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    const { filesSpace, folder } = await this.paths.place(folderId);
    const { signal } = new AbortController();
    return this.within(
      filesSpace,
      folder,
      { toFolderId: folder.parentId, name, landing, signal },
      madeBy,
    );
  }

  async settleMove(
    folderId: string,
    from: FilesSpacePath,
    to: FilesSpacePath,
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    const within = from.filesSpaceId === to.filesSpaceId;
    const entry = await this.index.entryAnywhere(folderId);
    if (entry !== undefined && !isAt(entry, from)) {
      return this.moved(folderId, within || !isAt(entry, to) ? null : await this.leftAt(from));
    }
    if (!within) return this.settleAcross(folderId, from, to, madeBy);
    const settled = await this.settleWithin(folderId, from, to, restarted(), madeBy);
    if (settled.state === "moved" || settled.leftBehind === null) return settled;
    return { ...settled, leftBehind: await this.removeLeftBehind(settled.leftBehind, madeBy) };
  }

  async removeLeftBehind(left: FilesSpacePath, madeBy: MadeBy): Promise<LeftBehind | null> {
    try {
      const filesSpace = await this.writes.filesSpaceOf(left.filesSpaceId);
      const sent = await this.writes.write(
        { filesSpace, paths: [left.path] },
        madeBy,
        async (storage) => {
          if ((await storage.stat(left.path)) === undefined) return undefined;
          const parent = await this.writes.madeFolders(filesSpace, storage, parentPath(left.path));
          await this.filesSpaceIndex.afterChange(filesSpace, storage, [parent.id]);
          const entry = await this.writes.entryAt(filesSpace.id, left.path);
          if (entry === undefined) return undefined;
          return this.bin.sendHeld(filesSpace, storage, entry.id, undefined, madeBy);
        },
      );
      if (sent !== undefined) await this.bin.recordDeleted(sent.item, sent.folderId, madeBy);
      return null;
    } catch (error) {
      if (error instanceof FilesSpaceNotFound) return null;
      return { filesSpaceId: left.filesSpaceId, path: left.path, error: this.why(error) };
    }
  }

  private async within(
    filesSpace: FilesSpace,
    folder: IndexedEntry,
    move: MoveWithin,
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    const from = { filesSpaceId: filesSpace.id, path: folder.path };
    const landings: FilesSpacePath[] = [];
    const given = {
      filesSpaceId: filesSpace.id,
      entryId: folder.id,
      toFolderId: move.toFolderId,
      name: move.name,
      onClash: "keep-both",
      onLanding: async (path: string) => {
        refuseCancelled(move.signal);
        await move.landing(from, { filesSpaceId: filesSpace.id, path });
        refuseCancelled(move.signal);
        landings.push({ filesSpaceId: filesSpace.id, path });
      },
    } as const;
    try {
      await this.transfers.move(given, madeBy);
      return await this.moved(folder.id, null);
    } catch (error) {
      if (error instanceof FilesSpaceNotFound) throw new KeptFolderGone(folder.id);
      const [landing] = landings;
      // Taken by another writer meanwhile, so what lies there is no part of this move.
      if (landing === undefined || isAlreadyThere(error)) return this.stayed(error, null);
      return this.settleWithin(folder.id, from, landing, error, madeBy);
    }
  }

  /** Ends a move within one storage by what lies at its two ends, deleting nothing. */
  private async settleWithin(
    folderId: string,
    from: FilesSpacePath,
    to: FilesSpacePath,
    cause: unknown,
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    const entry = await this.index.entryAnywhere(folderId);
    // A new case of its name alone is at both ends by its key, so then by its very path.
    const isPlaced = entry !== undefined && isAt(entry, to);
    if (isPlaced && (entry.path === to.path || !isAt(entry, from))) {
      return this.moved(folderId, null);
    }
    let lying: LyingAt;
    try {
      const filesSpace = await this.writes.filesSpaceOf(from.filesSpaceId);
      lying = await this.writes.readHolding(
        { filesSpace, paths: [from.path, to.path] },
        (storage) => lyingAt(storage, from.path, to.path),
      );
    } catch (error) {
      return this.stayed(error, null);
    }
    switch (lying) {
      case "neither":
        throw new KeptFolderGone(folderId);
      case "source":
        return this.stayed(cause, null);
      case "both":
        return this.stayed(cause, { ...to, error: this.why(cause) });
      case "landing":
        return this.endAtLanding(folderId, from, to, cause, madeBy);
    }
  }

  private async across(across: MoveAcross, madeBy: MadeBy): Promise<KeptFolderMoved> {
    const { folder, from, to, toFolder } = across;
    const source = { filesSpaceId: from.id, path: folder.path };
    const outcome: CopyOutcome = { leftBehind: null };
    try {
      await this.writes.writeAcross(
        { filesSpace: from, paths: [folder.path] },
        { filesSpace: to, paths: [childPath(toFolder.path, folder.name)] },
        madeBy,
        (fromStorage, toStorage) =>
          this.copyAndPlace(
            across,
            new StorageFailuresAs(
              fromStorage,
              (failure) => new FilesSpaceStorageFailure(from.id, from.name, failure),
            ),
            toStorage,
            outcome,
          ),
      );
    } catch (error) {
      const { landed } = outcome;
      if (landed === undefined || !(await this.isPlacedAt(folder.id, landed))) {
        return this.stayed(error, outcome.leftBehind);
      }
    }
    if (outcome.landed === undefined) throw new Error("A kept folder was placed nowhere.");
    await this.recordMoved(folder.id, folder.parentId, source, outcome.landed, madeBy);
    await this.readPlaced(folder.id, to, madeBy);
    return this.moved(folder.id, await this.deleteSource(from, folder, madeBy));
  }

  /** Copies the folder to the new place, checks it and places it there, or removes what it copied. */
  private async copyAndPlace(
    { folder, from, to, toFolder, move }: MoveAcross,
    source: FilesSpaceStorage,
    target: FilesSpaceStorage,
    outcome: CopyOutcome,
  ): Promise<void> {
    const now = await this.index.entryAnywhere(folder.id);
    if (now === undefined) throw new KeptFolderGone(folder.id);
    if ((await source.stat(now.path))?.kind !== "folder") {
      await refuseUnmounted(from, source);
      throw new KeptFolderGone(folder.id);
    }
    if (now.path !== folder.path || now.filesSpaceId !== folder.filesSpaceId) {
      throw new FilesSpaceRefused([`${folder.path} in ${from.name} was moved meanwhile.`]);
    }
    const { path } = await this.writes.landing(
      to,
      target,
      toFolder.path,
      folder.name,
      "keep-both",
      "folder",
    );
    await this.guard.refuseMove(folder, { filesSpaceId: to.id, path });
    const below = await itemsBelow(source, folder.path);
    refuseBadNamesBelow(below, path);
    refuseCancelled(move.signal);
    const landed = { filesSpaceId: to.id, path };
    await move.landing({ filesSpaceId: from.id, path: folder.path }, landed);
    refuseCancelled(move.signal);
    await target.makeFolder(path);
    outcome.landed = landed;
    try {
      await copyItems(folder.path, target, path, below, async (fromPath, toPath, size) => {
        refuseCancelled(move.signal);
        await copyAcross(source, fromPath, target, toPath, size, NO_PROGRESS);
      });
      refuseCancelled(move.signal);
      await refuseChangedSince(source, folder.path, below);
      await this.place(folder.id, toFolder.id, landed);
    } catch (error) {
      outcome.leftBehind = await this.removeCopy(target, folder.id, landed);
      throw error;
    }
  }

  /** Deletes a copy nothing is placed at yet; answers it when it couldn't be. */
  private async removeCopy(
    target: FilesSpaceStorage,
    folderId: string,
    landed: FilesSpacePath,
  ): Promise<LeftBehind | null> {
    try {
      if (await this.isPlacedAt(folderId, landed)) return null;
      if ((await target.stat(landed.path)) !== undefined) await target.delete(landed.path);
      return null;
    } catch (error) {
      return { ...landed, error: this.why(error) };
    }
  }

  private async deleteSource(
    from: FilesSpace,
    folder: IndexedEntry,
    madeBy: MadeBy,
  ): Promise<LeftBehind | null> {
    try {
      await this.writes.write(
        { filesSpace: from, paths: [folder.path] },
        madeBy,
        async (storage) => {
          if ((await storage.stat(folder.path)) !== undefined) await storage.delete(folder.path);
          if (folder.parentId !== null) {
            await this.filesSpaceIndex.afterChange(from, storage, [folder.parentId]);
          }
        },
      );
      return null;
    } catch (error) {
      return { filesSpaceId: from.id, path: folder.path, error: this.why(error) };
    }
  }

  private async settleAcross(
    folderId: string,
    from: FilesSpacePath,
    to: FilesSpacePath,
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    let sourceThere: boolean;
    let landingThere: boolean;
    try {
      sourceThere = await this.isThere(from);
      landingThere = !sourceThere && (await this.isThere(to));
    } catch (error) {
      return this.stayed(error, await this.leftAt(to));
    }
    // Placed only once all of it is copied, so the source is whole while the index names it.
    if (sourceThere) return this.stayed(restarted(), await this.deleteCopy(to, madeBy));
    if (!landingThere) throw new KeptFolderGone(folderId);
    // Nothing shows that the copy is whole, and it may be the only one left: neither placed nor deleted.
    return this.stayed(restarted(), { ...to, error: this.why(restarted()) });
  }

  /** Ends as moved a move whose folder lies whole at its landing, unknown to the index. */
  private async endAtLanding(
    folderId: string,
    from: FilesSpacePath,
    to: FilesSpacePath,
    cause: unknown,
    madeBy: MadeBy,
  ): Promise<KeptFolderMoved> {
    try {
      await this.placeAt(folderId, from, to, madeBy);
    } catch (error) {
      return this.stayed(error, null);
    }
    return this.moved(folderId, await this.leftAt(from, cause));
  }

  private async deleteCopy(copy: FilesSpacePath, madeBy: MadeBy): Promise<LeftBehind | null> {
    try {
      const filesSpace = await this.writes.filesSpaceOf(copy.filesSpaceId);
      await this.writes.write({ filesSpace, paths: [copy.path] }, madeBy, async (storage) => {
        if ((await storage.stat(copy.path)) !== undefined) await storage.delete(copy.path);
        const parent = await this.writes.entryAt(filesSpace.id, parentPath(copy.path));
        if (parent !== undefined) {
          await this.filesSpaceIndex.afterChange(filesSpace, storage, [parent.id]);
        }
      });
      return null;
    } catch (error) {
      if (error instanceof FilesSpaceNotFound) return null;
      return { ...copy, error: this.why(error) };
    }
  }

  /** Whether a folder is at a path on its storage; never in a Files space since removed. */
  private async isThere({ filesSpaceId, path }: FilesSpacePath): Promise<boolean> {
    let filesSpace: FilesSpace;
    try {
      filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    } catch (error) {
      if (error instanceof FilesSpaceNotFound) return false;
      throw error;
    }
    return this.storages.withStorage(filesSpace, (storage) => isFolderAt(storage, path));
  }

  /** What still lies at a path a move is done with, or may lie there while its storage is away. */
  private async leftAt(
    place: FilesSpacePath,
    cause: unknown = restarted(),
  ): Promise<LeftBehind | null> {
    try {
      return (await this.isThere(place)) ? { ...place, error: this.why(cause) } : null;
    } catch (error) {
      return { ...place, error: this.why(error) };
    }
  }

  private async isPlacedAt(folderId: string, place: FilesSpacePath): Promise<boolean> {
    const entry = await this.index.entryAnywhere(folderId);
    return entry !== undefined && isAt(entry, place);
  }

  /** Puts the id at a place its folder lies at already, which the index never heard of. */
  private async placeAt(
    folderId: string,
    from: FilesSpacePath,
    to: FilesSpacePath,
    madeBy: MadeBy,
  ): Promise<void> {
    const filesSpace = await this.writes.filesSpaceOf(to.filesSpaceId);
    const parent =
      (await this.writes.entryAt(filesSpace.id, parentPath(to.path))) ??
      (await this.writes.write({ filesSpace, paths: [to.path] }, madeBy, (storage) =>
        this.writes.madeFolders(filesSpace, storage, parentPath(to.path)),
      ));
    await this.place(folderId, parent.id, to);
    const wasIn = await this.writes.folderIdAt(from.filesSpaceId, parentPath(from.path));
    await this.recordMoved(folderId, wasIn, from, to, madeBy);
    await this.readPlaced(folderId, filesSpace, madeBy);
  }

  private place(folderId: string, parentId: string, at: FilesSpacePath): Promise<void> {
    return this.index.place({
      id: folderId,
      filesSpaceId: at.filesSpaceId,
      parentId,
      name: at.path.slice(at.path.lastIndexOf("/") + 1),
      path: at.path,
      pathKey: pathKey(at.path),
      kind: "folder",
    });
  }

  /** Reads the placed folder, and the one it is in, again; the index names its place already. */
  private async readPlaced(folderId: string, to: FilesSpace, madeBy: MadeBy): Promise<void> {
    const entry = await this.index.entry(to.id, folderId);
    if (entry === undefined || entry.parentId === null) return;
    const { parentId, name, path, kind } = entry;
    const placed = { id: folderId, filesSpaceId: to.id, parentId, name, path, kind };
    try {
      await this.writes.write({ filesSpace: to, paths: [path] }, madeBy, (storage) =>
        this.filesSpaceIndex.afterChange(
          to,
          storage,
          [parentId],
          [{ ...placed, pathKey: entry.pathKey }],
        ),
      );
    } catch (error) {
      this.logger.warn(`${path} in ${to.name} is moved, but wasn't read again: ${String(error)}`);
    }
  }

  private async recordMoved(
    folderId: string,
    wasIn: string | null,
    from: FilesSpacePath,
    to: FilesSpacePath,
    madeBy: MadeBy,
  ): Promise<void> {
    if (from.filesSpaceId === to.filesSpaceId && parentPath(from.path) === parentPath(to.path)) {
      return this.writes.recorded(
        {
          change: "rename",
          entryId: folderId,
          path: from.path,
          toPath: to.path,
          detail: { folderId: wasIn },
        },
        new FilesSpaceEntryRenamed(from.filesSpaceId, folderId, from.path, to.path, madeBy),
      );
    }
    const toSpace = await this.writes.filesSpaceOf(to.filesSpaceId);
    const placed = await this.index.entry(to.filesSpaceId, folderId);
    await this.writes.recorded(
      {
        change: "move",
        entryId: folderId,
        path: from.path,
        toPath: to.path,
        detail: {
          folderId: wasIn,
          toFolderId: placed?.parentId ?? null,
          ...(from.filesSpaceId !== to.filesSpaceId && {
            toFilesSpaceId: toSpace.id,
            toFilesSpaceName: toSpace.name,
          }),
        },
      },
      new FilesSpaceEntryMoved(
        from.filesSpaceId,
        folderId,
        from.path,
        to.filesSpaceId,
        to.path,
        madeBy,
      ),
    );
  }

  private async moved(folderId: string, leftBehind: LeftBehind | null): Promise<KeptFolderMoved> {
    const folder = await this.paths.locate(folderId);
    if (folder === undefined) throw new KeptFolderGone(folderId);
    return { state: "moved", folder, leftBehind };
  }

  private stayed(error: unknown, leftBehind: LeftBehind | null): KeptFolderMoved {
    if (error instanceof KeptFolderGone) throw error;
    const unreachable = error instanceof StorageFailure && error.marksUnreachable;
    return { state: "stayed", why: this.why(error), unreachable, leftBehind };
  }

  /** An error in words for the user; one of no kind Files knows is logged too. */
  private why(error: unknown): string {
    if (error instanceof FilesSpaceStorageFailure && error.marksUnreachable) {
      return `${error.filesSpaceName} can't be reached.`;
    }
    const known =
      error instanceof StorageFailure ||
      error instanceof FilesSpaceRefused ||
      error instanceof FilesSpaceNotFound;
    if (!known) this.logger.error("A kept folder's move failed", stackOf(error));
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Where a folder is whole after its storage's own move stopped: at the landing once that holds all
 * the source still does, since a storage that copies deletes the source only once all is copied.
 */
async function lyingAt(storage: FilesSpaceStorage, from: string, to: string): Promise<LyingAt> {
  const atSource = await isFolderAt(storage, from);
  const atLanding = await isFolderAt(storage, to);
  if (!atSource) return atLanding ? "landing" : "neither";
  if (!atLanding) return "source";
  const landed = new Set((await itemsBelow(storage, to)).map(itemKey));
  const left = await itemsBelow(storage, from);
  return left.every((item) => landed.has(itemKey(item))) ? "landing" : "both";
}

/** Whether a folder is at a path in its very case: some storages answer a stat in any case. */
async function isFolderAt(storage: FilesSpaceStorage, path: string): Promise<boolean> {
  if ((await storage.stat(path))?.kind !== "folder") return false;
  const name = storedName(path.slice(path.lastIndexOf("/") + 1));
  const listings = await listWhole(storage, parentPath(path));
  return listings.some((listing) => storedName(listing.name) === name);
}

/** Refuses when what is below the folder isn't what was copied, so no later change is deleted. */
async function refuseChangedSince(
  source: FilesSpaceStorage,
  path: string,
  copied: readonly ItemBelow[],
): Promise<void> {
  const now = datedKeys(await itemsBelow(source, path));
  if (now !== datedKeys(copied)) {
    throw new FilesSpaceRefused([`${path} changed while it was moved. Move it again.`]);
  }
}

function datedKeys(items: readonly ItemBelow[]): string {
  return items
    .map((item) => `${itemKey(item)}/${item.modifiedAt?.getTime()}`)
    .toSorted()
    .join("\n");
}

function itemKey({ path, kind, size }: ItemBelow): string {
  return `${path}/${kind}/${size}`;
}

function isAt(entry: IndexedEntry, place: FilesSpacePath): boolean {
  return entry.filesSpaceId === place.filesSpaceId && pathKey(entry.path) === pathKey(place.path);
}

function isAlreadyThere(error: unknown): boolean {
  return error instanceof StorageFailure && error.kind === "already-there";
}

function refuseCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new FilesSpaceRefused(["Cancelled."]);
}

function restarted(): Error {
  return new FilesSpaceRefused(["The Office restarted."]);
}

function stackOf(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}
