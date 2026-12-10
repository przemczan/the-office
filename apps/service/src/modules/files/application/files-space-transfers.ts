import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceEntryCopied,
  FilesSpaceEntryMoved,
  FilesSpaceEntryRenamed,
  FilesSpaceTransferProgressed,
  type MadeBy,
} from "../domain/files-space-events.js";
import type { EntryKind, OnClash } from "../domain/files-space-records.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import {
  NAME_PROBLEM_WORDS,
  nameProblems,
  pathKey,
  pathRefusals,
  sameName,
  storedName,
} from "../domain/names.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { UPLOAD_PART_BYTES } from "../domain/upload.js";
import type { IndexedEntry, PlacedEntry } from "../ports/files-space-index-repository.js";
import {
  FilesSpaceStorage,
  type ByteRange,
  type OnTransferProgress,
  type SpaceLeft,
  type StorageListPage,
  type StorageStat,
  type WriteStart,
  type WriteToken,
} from "../ports/files-space-storage.js";
import { FilesSpaceIndex, listWhole } from "./files-space-index.js";
import { childPath, FilesSpaceWrites, type Landing } from "./files-space-writes.js";

/** A move's or a copy's file or folder, and where it goes. */
export interface TransferGiven {
  readonly filesSpaceId: string;
  readonly entryId: string;
  /** Its own Files space when left out. */
  readonly toFilesSpaceId?: string;
  /** Null for the root. */
  readonly toFolderId: string | null;
  /** Its own name when left out. */
  readonly name?: string;
  readonly onClash: OnClash;
  /** Names the progress events of a long move or copy. */
  readonly transferId?: string;
}

export interface MoveGiven extends TransferGiven {
  readonly changeTag?: string;
}

/** A move or copy as read from the index, before its storage is touched. */
interface Transfer {
  readonly from: FilesSpace;
  readonly to: FilesSpace;
  readonly entry: IndexedEntry;
  /** Never the root, which is refused. */
  readonly parentId: string;
  readonly toFolder: IndexedEntry;
  /** The name it goes under, as stored. */
  readonly name: string;
  readonly transferId: string | undefined;
}

/** One file or folder below a folder going from one Files space to another, by its path from it. */
interface ItemBelow {
  readonly path: string;
  readonly kind: EntryKind;
  readonly size: number;
}

type Placed = Exclude<Landing, { kind: "skip" }>;

/**
 * Moving, renaming and copying (spec §2.17, "Moving, renaming and copying"), within a Files space
 * or between two, through the write gate; each answers the entry where it landed, or null when
 * skipped onto a name already there. Within one Files space the storage moves or copies; between
 * two, each file is read from one and written to the other in parts, its size checked, and a move
 * deletes the source only once all of it is copied.
 */
@Injectable()
export class FilesSpaceTransfers {
  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly filesSpaceIndex: FilesSpaceIndex,
    private readonly events: EventBus,
  ) {}

  /** A move, or a rename when it stays in its folder under a new name; it keeps its id. */
  async move(given: MoveGiven, madeBy: MadeBy): Promise<IndexedEntry | null> {
    const transfer = await this.transferOf(given);
    const { from, to, entry, parentId, toFolder, name } = transfer;
    const inItsFolder = from.id === to.id && toFolder.id === parentId;
    if (inItsFolder && name === entry.name) return entry;
    if (from.id !== to.id)
      return this.across(transfer, "move", given.onClash, madeBy, given.changeTag);
    const toPath = childPath(toFolder.path, name);
    return this.writes.write(
      { filesSpace: from, paths: [entry.path, toPath] },
      madeBy,
      async (storage) => {
        const stat = await this.writes.checkChangeTag(from, storage, entry.path, given.changeTag);
        if (stat === undefined) throw FilesSpaceNotFound.entry(from.name, entry.path);
        const landing: Landing =
          inItsFolder && sameName(name, entry.name)
            ? caseChange(toPath)
            : await this.writes.landing(
                from,
                storage,
                toFolder.path,
                name,
                given.onClash,
                stat.kind,
              );
        if (landing.kind === "skip") return null;
        if (landing.kind === "replace") await this.replaceInBin(from, storage, landing, madeBy);
        await storage.move(entry.path, landing.path, this.progressOf(transfer));
        await this.filesSpaceIndex.afterChange(
          from,
          storage,
          [parentId, toFolder.id],
          [placed(entry.id, to, toFolder, landing, stat.kind)],
        );
        if (inItsFolder) {
          await this.writes.recorded(
            {
              change: "rename",
              entryId: entry.id,
              path: entry.path,
              toPath: landing.path,
              detail: { folderId: parentId },
            },
            new FilesSpaceEntryRenamed(from.id, entry.id, entry.path, landing.path, madeBy),
          );
        } else {
          await this.writes.recorded(
            {
              change: "move",
              entryId: entry.id,
              path: entry.path,
              toPath: landing.path,
              detail: { folderId: parentId, toFolderId: toFolder.id },
            },
            new FilesSpaceEntryMoved(from.id, entry.id, entry.path, to.id, landing.path, madeBy),
          );
        }
        return this.writes.entryOf(from, entry.id);
      },
    );
  }

  /** A copy, which gets ids of its own; a Replace keeps the id of the file it goes over. */
  async copy(given: TransferGiven, madeBy: MadeBy): Promise<IndexedEntry | null> {
    const transfer = await this.transferOf(given);
    const { from, to, entry, toFolder, name } = transfer;
    if (from.id !== to.id) return this.across(transfer, "copy", given.onClash, madeBy, undefined);
    const toPath = childPath(toFolder.path, name);
    const ontoItself = toFolder.id === transfer.parentId && sameName(name, entry.name);
    if (ontoItself && given.onClash === "replace") {
      throw new FilesSpaceRefused([`A copy of ${entry.path} can't replace ${entry.path} itself.`]);
    }
    return this.writes.write(
      { filesSpace: from, paths: [entry.path, toPath] },
      madeBy,
      async (storage) => {
        const stat = await storage.stat(entry.path);
        if (stat === undefined) throw FilesSpaceNotFound.entry(from.name, entry.path);
        const landing = await this.writes.landing(
          from,
          storage,
          toFolder.path,
          name,
          given.onClash,
          stat.kind,
        );
        if (landing.kind === "skip") return null;
        const progress = this.progressOf(transfer);
        let copy: IndexedEntry;
        if (stat.kind === "file") {
          ({ entry: copy } = await this.writes.landFile(
            from,
            storage,
            toFolder,
            landing,
            madeBy,
            () => storage.copy(entry.path, landing.path, progress),
          ));
        } else {
          await storage.copy(entry.path, landing.path, progress);
          const id = randomUUID();
          await this.filesSpaceIndex.afterChange(
            from,
            storage,
            [toFolder.id],
            [placed(id, to, toFolder, landing, "folder")],
          );
          copy = await this.writes.entryOf(from, id);
        }
        await this.recordCopy(transfer, copy, madeBy);
        return copy;
      },
    );
  }

  /**
   * Reads the move or copy from the index and refuses what can never be done: the root, a name
   * written outside The Office that breaks the rule and isn't being renamed, and a folder into
   * itself or below it.
   */
  private async transferOf(given: TransferGiven): Promise<Transfer> {
    const from = await this.writes.filesSpaceOf(given.filesSpaceId);
    const to =
      given.toFilesSpaceId === undefined || given.toFilesSpaceId === from.id
        ? from
        : await this.writes.filesSpaceOf(given.toFilesSpaceId);
    const entry = await this.writes.entryOf(from, given.entryId);
    if (entry.parentId === null) {
      throw new FilesSpaceRefused([`${from.name}'s root folder can't be moved or copied.`]);
    }
    const toFolder = await this.writes.folderOf(to, given.toFolderId);
    const name = given.name === undefined ? entry.name : storedName(given.name);
    const problems = nameProblems(entry.name);
    if (name === entry.name && problems.length > 0) {
      throw new FilesSpaceRefused([
        `${entry.path} has a name that breaks the name rule (${problems.map((problem) => NAME_PROBLEM_WORDS[problem]).join(" ")}); rename it before moving or copying it.`,
      ]);
    }
    if (
      from.id === to.id &&
      entry.kind === "folder" &&
      (toFolder.id === entry.id || toFolder.pathKey.startsWith(`${entry.pathKey}/`))
    ) {
      throw new FilesSpaceRefused([`${entry.path} can't go into itself or a folder below it.`]);
    }
    return {
      from,
      to,
      entry,
      parentId: entry.parentId,
      toFolder,
      name,
      transferId: given.transferId,
    };
  }

  /**
   * A move or copy from one Files space to another: each file read from one and written to the
   * other in parts, its written size checked; then, on a move, the source deleted. A failure on
   * the way removes what was copied and leaves the source whole.
   */
  private across(
    transfer: Transfer,
    kind: "move" | "copy",
    onClash: OnClash,
    madeBy: MadeBy,
    changeTag: string | undefined,
  ): Promise<IndexedEntry | null> {
    const { from, to, entry, parentId, toFolder, name } = transfer;
    return this.writes.writeAcross(
      { filesSpace: from, paths: [entry.path] },
      { filesSpace: to, paths: [childPath(toFolder.path, name)] },
      madeBy,
      async (fromStorage, toStorage) => {
        const source = new NamingFailures(from, fromStorage);
        const stat = await this.writes.checkChangeTag(from, source, entry.path, changeTag);
        if (stat === undefined) throw FilesSpaceNotFound.entry(from.name, entry.path);
        const landing = await this.writes.landing(
          to,
          toStorage,
          toFolder.path,
          name,
          onClash,
          stat.kind,
        );
        if (landing.kind === "skip") return null;
        const below = stat.kind === "folder" ? await itemsBelow(source, entry.path) : [];
        const refusals = below.flatMap((item) =>
          pathRefusals(childPath(landing.path, item.path)).map(
            (refusal) => `${item.path}: ${refusal}`,
          ),
        );
        if (refusals.length > 0) throw new FilesSpaceRefused(refusals);
        const progress = new Progress(
          this.events,
          transfer,
          stat.kind === "file" ? [{ path: "", kind: "file", size: stat.size }] : below,
        );
        const copyFile = (fromPath: string, toPath: string, size: number) =>
          copyAcross(source, fromPath, toStorage, toPath, size, progress);

        let copy: IndexedEntry | undefined;
        if (stat.kind === "file" && kind === "copy") {
          ({ entry: copy } = await this.writes.landFile(
            to,
            toStorage,
            toFolder,
            landing,
            madeBy,
            () => copyFile(entry.path, landing.path, stat.size),
          ));
        } else if (stat.kind === "file") {
          if (landing.kind === "replace") await this.replaceInBin(to, toStorage, landing, madeBy);
          await copyFile(entry.path, landing.path, stat.size);
          await deleteSourceOrRollBack(source, entry.path, toStorage, landing.path);
        } else {
          await copyFolderAcross(entry.path, toStorage, landing.path, below, copyFile);
          if (kind === "move") {
            try {
              await source.delete(entry.path);
            } catch (error) {
              // A folder's delete may stop partway, so the copy is kept rather than lose files.
              await this.filesSpaceIndex.afterChange(to, toStorage, [toFolder.id]);
              await this.filesSpaceIndex.afterChange(from, source, [parentId]);
              throw error;
            }
          }
        }

        if (kind === "move") {
          await this.filesSpaceIndex.afterChange(
            to,
            toStorage,
            [toFolder.id],
            [placed(entry.id, to, toFolder, landing, stat.kind)],
          );
          await this.filesSpaceIndex.afterChange(from, source, [parentId]);
          await this.writes.recorded(
            {
              change: "move",
              entryId: entry.id,
              path: entry.path,
              toPath: landing.path,
              detail: {
                folderId: parentId,
                toFolderId: toFolder.id,
                toFilesSpaceId: to.id,
                toFilesSpaceName: to.name,
              },
            },
            new FilesSpaceEntryMoved(from.id, entry.id, entry.path, to.id, landing.path, madeBy),
          );
          return this.writes.entryOf(to, entry.id);
        }
        if (copy === undefined) {
          const id = randomUUID();
          await this.filesSpaceIndex.afterChange(
            to,
            toStorage,
            [toFolder.id],
            [placed(id, to, toFolder, landing, "folder")],
          );
          copy = await this.writes.entryOf(to, id);
        }
        await this.recordCopy(transfer, copy, madeBy);
        return copy;
      },
    );
  }

  /** Sends the file a move replaces to the bin under its own id, as a delete would. */
  private async replaceInBin(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    landing: Extract<Landing, { kind: "replace" }>,
    madeBy: MadeBy,
  ): Promise<void> {
    const held = await this.writes.entryAt(filesSpace.id, landing.replacedPath);
    await this.writes.sendToBin(
      filesSpace,
      storage,
      {
        entryId: held?.id ?? randomUUID(),
        kind: "file",
        name: landing.replaced.name,
        path: landing.replacedPath,
        size: landing.replaced.size,
      },
      "replaced",
      madeBy,
    );
  }

  private recordCopy(transfer: Transfer, copy: IndexedEntry, madeBy: MadeBy): Promise<void> {
    const { from, to, entry, parentId, toFolder } = transfer;
    return this.writes.recorded(
      {
        change: "copy",
        entryId: entry.id,
        path: entry.path,
        toPath: copy.path,
        detail: {
          copyEntryId: copy.id,
          folderId: parentId,
          toFolderId: toFolder.id,
          ...(to.id !== from.id && { toFilesSpaceId: to.id, toFilesSpaceName: to.name }),
        },
      },
      new FilesSpaceEntryCopied(from.id, entry.id, entry.path, to.id, copy.id, copy.path, madeBy),
    );
  }

  /** A storage's own move or copy reports its progress as the transfer's, when it is named. */
  private progressOf({ transferId, from }: Transfer): OnTransferProgress | undefined {
    if (transferId === undefined) return undefined;
    return ({ files, bytes }) => {
      // The bus settles every handler itself, so nothing is left to reject.
      this.events
        .publish(new FilesSpaceTransferProgressed(transferId, from.id, files, bytes))
        .catch(() => undefined);
    };
  }
}

/** A rename that changes the case of a name alone, which its folder holds as its own. */
function caseChange(path: string): Landing {
  const refusals = pathRefusals(path);
  if (refusals.length > 0) throw new FilesSpaceRefused(refusals);
  const slash = path.lastIndexOf("/");
  return { kind: "free", name: path.slice(slash + 1), path };
}

function placed(
  id: string,
  filesSpace: FilesSpace,
  folder: IndexedEntry,
  landing: Placed,
  kind: EntryKind,
): PlacedEntry {
  return {
    id,
    filesSpaceId: filesSpace.id,
    parentId: folder.id,
    name: landing.name,
    path: landing.path,
    pathKey: pathKey(landing.path),
    kind,
  };
}

/** Every file and folder below a folder, each folder before what it holds. */
async function itemsBelow(storage: FilesSpaceStorage, folderPath: string): Promise<ItemBelow[]> {
  const items: ItemBelow[] = [];
  const folders = [""];
  for (let next = folders.shift(); next !== undefined; next = folders.shift()) {
    for (const listing of await listWhole(
      storage,
      next === "" ? folderPath : childPath(folderPath, next),
    )) {
      const path = childPath(next, listing.name);
      items.push({ path, kind: listing.kind, size: listing.size });
      if (listing.kind === "folder") folders.push(path);
    }
  }
  return items;
}

/** Copies a folder whole to a free name of another storage, or removes all it made and throws. */
async function copyFolderAcross(
  fromPath: string,
  target: FilesSpaceStorage,
  toPath: string,
  below: readonly ItemBelow[],
  copyFile: (fromPath: string, toPath: string, size: number) => Promise<void>,
): Promise<void> {
  await target.makeFolder(toPath);
  try {
    for (const item of below) {
      const itemTo = childPath(toPath, item.path);
      if (item.kind === "folder") await target.makeFolder(itemTo);
      else await copyFile(childPath(fromPath, item.path), itemTo, item.size);
    }
  } catch (error) {
    await target.delete(toPath).catch(() => undefined);
    throw error;
  }
}

/**
 * Copies one file to a free name of another storage in parts, then checks the size written; a
 * failure leaves nothing at the name it was written to.
 */
async function copyAcross(
  source: FilesSpaceStorage,
  fromPath: string,
  target: FilesSpaceStorage,
  toPath: string,
  size: number,
  progress: Progress,
): Promise<void> {
  const partSize = UPLOAD_PART_BYTES;
  let token: WriteToken = await target.beginWrite(toPath, { mode: "if-free", size, partSize });
  let completed = false;
  try {
    const parts = Math.max(1, Math.ceil(size / partSize));
    for (let number = 1; number <= parts; number += 1) {
      const start = (number - 1) * partSize;
      const end = Math.min(size, start + partSize) - 1;
      const part = size === 0 ? Readable.from([]) : await source.read(fromPath, { start, end });
      token = await target.writePart(token, number, part);
      await progress.bytesDone(end - start + 1);
    }
    await target.completeWrite(token);
    completed = true;
    const written = await target.stat(toPath);
    if (written?.kind !== "file" || written.size !== size) {
      throw new FilesSpaceRefused([
        `The copy of ${fromPath} holds ${written?.size ?? 0} bytes, not its ${size}; nothing was copied.`,
      ]);
    }
    await progress.fileDone();
  } catch (error) {
    if (completed) await target.delete(toPath).catch(() => undefined);
    else await target.abortWrite(token).catch(() => undefined);
    throw error;
  }
}

/** Deletes a moved file's source; when that fails, the copy goes, so the file stays where it was. */
async function deleteSourceOrRollBack(
  source: FilesSpaceStorage,
  fromPath: string,
  target: FilesSpaceStorage,
  toPath: string,
): Promise<void> {
  try {
    await source.delete(fromPath);
  } catch (error) {
    await target.delete(toPath).catch(() => undefined);
    throw error;
  }
}

/** How far a move or copy between two Files spaces has gone, sent out when it is named. */
class Progress {
  private readonly files: { done: number; readonly total: number };
  private readonly bytes: { done: number; readonly total: number };

  constructor(
    private readonly events: EventBus,
    private readonly transfer: Transfer,
    items: readonly ItemBelow[],
  ) {
    const files = items.filter(({ kind }) => kind === "file");
    this.files = { done: 0, total: files.length };
    this.bytes = { done: 0, total: files.reduce((sum, { size }) => sum + size, 0) };
  }

  bytesDone(count: number): Promise<void> {
    this.bytes.done += Math.max(count, 0);
    return this.send();
  }

  fileDone(): Promise<void> {
    this.files.done += 1;
    return this.send();
  }

  private async send(): Promise<void> {
    const { transferId, from } = this.transfer;
    if (transferId === undefined) return;
    await this.events.publish(
      new FilesSpaceTransferProgressed(transferId, from.id, { ...this.files }, { ...this.bytes }),
    );
  }
}

/**
 * The source storage of a write across two Files spaces, whose failures name its own Files space:
 * the write gate opens the target inside it, and would otherwise name the target for them.
 */
class NamingFailures extends FilesSpaceStorage {
  constructor(
    private readonly filesSpace: FilesSpace,
    private readonly storage: FilesSpaceStorage,
  ) {
    super();
  }

  list(path: string, cursor?: string): Promise<StorageListPage> {
    return this.naming(() => this.storage.list(path, cursor));
  }

  stat(path: string): Promise<StorageStat | undefined> {
    return this.naming(() => this.storage.stat(path));
  }

  read(path: string, range?: ByteRange): Promise<Readable> {
    return this.naming(() => this.storage.read(path, range));
  }

  beginWrite(path: string, start: WriteStart): Promise<WriteToken> {
    return this.naming(() => this.storage.beginWrite(path, start));
  }

  writePart(token: WriteToken, partNumber: number, part: Readable): Promise<WriteToken> {
    return this.naming(() => this.storage.writePart(token, partNumber, part));
  }

  completeWrite(token: WriteToken): Promise<void> {
    return this.naming(() => this.storage.completeWrite(token));
  }

  abortWrite(token: WriteToken): Promise<void> {
    return this.naming(() => this.storage.abortWrite(token));
  }

  makeFolder(path: string): Promise<void> {
    return this.naming(() => this.storage.makeFolder(path));
  }

  move(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return this.naming(() => this.storage.move(from, to, onProgress));
  }

  copy(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return this.naming(() => this.storage.copy(from, to, onProgress));
  }

  delete(path: string): Promise<void> {
    return this.naming(() => this.storage.delete(path));
  }

  spaceLeft(): Promise<SpaceLeft> {
    return this.naming(() => this.storage.spaceLeft());
  }

  private async naming<Result>(call: () => Promise<Result>): Promise<Result> {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof StorageFailure) || error instanceof FilesSpaceStorageFailure) {
        throw error;
      }
      throw new FilesSpaceStorageFailure(this.filesSpace.id, this.filesSpace.name, error);
    }
  }
}
