import { randomUUID } from "node:crypto";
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
import type { IndexedEntry, PlacedEntry } from "../ports/files-space-index-repository.js";
import type { FilesSpaceStorage, OnTransferProgress } from "../ports/files-space-storage.js";
import { FilesSpaceIndex } from "./files-space-index.js";
import {
  copyItems,
  itemsBelow,
  refuseBadNamesBelow,
  type ItemBelow,
} from "./copy-folder-across.js";
import { copyAcross, stageAcross, StorageFailuresAs, type CopyProgress } from "./copy-across.js";
import { childPath, FilesSpaceWrites, type Landing } from "./files-space-writes.js";
import { ToolsFolderGuard } from "./tools-folder-guard.js";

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
  /** Awaited with the path it lands at before the storage is changed; within one Files space alone. */
  readonly onLanding?: (path: string) => Promise<void>;
}

/** A move or copy as read from the index, before its storage is touched. */
export interface Transfer {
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
    private readonly guard: ToolsFolderGuard,
  ) {}

  /** A move, or a rename when it stays in its folder under a new name; it keeps its id. */
  async move(given: MoveGiven, madeBy: MadeBy): Promise<IndexedEntry | null> {
    const transfer = await this.transferOf(given);
    const { from, to, entry, parentId, toFolder, name } = transfer;
    if (from.id !== to.id)
      return this.across(transfer, "move", given.onClash, madeBy, given.changeTag);
    if (toFolder.id === parentId && name === entry.name) return entry;
    return this.writes.write(
      { filesSpace: from, paths: [entry.path, childPath(toFolder.path, name)] },
      madeBy,
      (storage) => this.moveHeld(storage, transfer, given, madeBy),
    );
  }

  /** A move within one Files space, for a caller inside a write that holds both its paths. */
  async moveHeld(
    storage: FilesSpaceStorage,
    transfer: Transfer,
    given: Pick<MoveGiven, "onClash" | "changeTag" | "onLanding">,
    madeBy: MadeBy,
  ): Promise<IndexedEntry | null> {
    const { from: filesSpace, entry, parentId, toFolder, name } = transfer;
    const inItsFolder = toFolder.id === parentId;
    const stat = await this.writes.checkChangeTag(filesSpace, storage, entry.path, given.changeTag);
    if (stat === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, entry.path);
    const landing: Landing =
      inItsFolder && sameName(name, entry.name)
        ? caseChange(childPath(toFolder.path, name))
        : await this.writes.landing(
            filesSpace,
            storage,
            toFolder.path,
            name,
            given.onClash,
            stat.kind,
          );
    if (landing.kind === "skip") return null;
    if (stat.kind === "folder" && !inItsFolder) {
      await this.guard.refuseMove(entry, { filesSpaceId: filesSpace.id, path: landing.path });
    }
    await given.onLanding?.(landing.path);
    const land = () => storage.move(entry.path, landing.path, this.progressOf(transfer));
    if (landing.kind === "replace") {
      await this.writes.replacing(filesSpace, storage, landing, madeBy, land);
    } else {
      await land();
    }
    await this.filesSpaceIndex.afterChange(
      filesSpace,
      storage,
      [parentId, toFolder.id],
      [placed(entry.id, filesSpace, toFolder, landing, stat.kind)],
    );
    await this.recordMove(transfer, landing.path, madeBy);
    return this.writes.entryOf(filesSpace, entry.id);
  }

  private recordMove(transfer: Transfer, toPath: string, madeBy: MadeBy): Promise<void> {
    const { from, to, entry, parentId, toFolder } = transfer;
    const history = { entryId: entry.id, path: entry.path, toPath };
    if (from.id === to.id && toFolder.id === parentId) {
      return this.writes.recorded(
        { ...history, change: "rename", detail: { folderId: parentId } },
        new FilesSpaceEntryRenamed(from.id, entry.id, entry.path, toPath, madeBy),
      );
    }
    return this.writes.recorded(
      {
        ...history,
        change: "move",
        detail: {
          folderId: parentId,
          toFolderId: toFolder.id,
          ...(from.id !== to.id && { toFilesSpaceId: to.id, toFilesSpaceName: to.name }),
        },
      },
      new FilesSpaceEntryMoved(from.id, entry.id, entry.path, to.id, toPath, madeBy),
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
            () =>
              Promise.resolve({
                complete: () => storage.copy(entry.path, landing.path, progress),
                abort: () => Promise.resolve(),
              }),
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
      { filesSpace: from, paths: [entry.path], readOnly: kind === "copy" },
      { filesSpace: to, paths: [childPath(toFolder.path, name)] },
      madeBy,
      async (fromStorage, toStorage) => {
        const source = new StorageFailuresAs(
          fromStorage,
          (failure) => new FilesSpaceStorageFailure(from.id, from.name, failure),
        );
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
        refuseBadNamesBelow(below, landing.path);
        if (kind === "move" && stat.kind === "folder") {
          await this.guard.refuseMove(entry, { filesSpaceId: to.id, path: landing.path });
        }
        const progress = new Progress(
          this.events,
          transfer,
          stat.kind === "file" ? [{ path: "", ...stat }] : below,
        );
        const copyFile = async (fromPath: string, toPath: string, size: number) => {
          await copyAcross(source, fromPath, toStorage, toPath, size, progress);
        };

        let copy: IndexedEntry | undefined;
        if (stat.kind === "file" && kind === "copy") {
          ({ entry: copy } = await this.writes.landFile(
            to,
            toStorage,
            toFolder,
            landing,
            madeBy,
            () => stageAcross(source, entry.path, toStorage, landing.path, stat.size, progress),
          ));
        } else if (stat.kind === "file") {
          const staged = await stageAcross(
            source,
            entry.path,
            toStorage,
            landing.path,
            stat.size,
            progress,
          );
          const land = async () => {
            await staged.complete();
            await deleteSourceOrRollBack(source, entry.path, toStorage, landing.path);
          };
          try {
            if (landing.kind === "replace") {
              await this.writes.replacing(to, toStorage, landing, madeBy, land);
            } else {
              await land();
            }
          } catch (error) {
            await staged.abort().catch(() => undefined);
            throw error;
          }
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
          await this.recordMove(transfer, landing.path, madeBy);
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
    await copyItems(fromPath, target, toPath, below, copyFile);
  } catch (error) {
    await target.delete(toPath).catch(() => undefined);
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
class Progress implements CopyProgress {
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
