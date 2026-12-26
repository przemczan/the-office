import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { binFolderOf, type BinItem } from "../domain/bin-item.js";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceBinEmptied,
  FilesSpaceEntryDeletedForGood,
  FilesSpaceEntryDeletedToBin,
  FilesSpaceEntryRestored,
  type MadeBy,
} from "../domain/files-space-events.js";
import type { OnClash } from "../domain/files-space-records.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { pathKey } from "../domain/names.js";
import { isAtOrBelow } from "../domain/project-space.js";
import {
  FilesSpaceBinRepository,
  type BinNarrowing,
  type BinPageCursor,
} from "../ports/files-space-bin-repository.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
  type PlacedEntry,
} from "../ports/files-space-index-repository.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { ProjectNames } from "../ports/project-names.js";
import { ProjectSpaceRepository } from "../ports/project-space-repository.js";
import { FilesSpaceCopyGate } from "./files-space-copy-gate.js";
import { FilesSpaceIndex } from "./files-space-index.js";
import { childPath, FilesSpaceWrites, parentPath } from "./files-space-writes.js";
import { ToolsFolderGuard } from "./tools-folder-guard.js";

/** The daily run's name in the logs. */
export const BIN_PERIOD_SWEEP = "deleting for good what passed the Bin period";

/** How many items a page of the bin holds, as the contracts' `PAGE_SIZE` for a list that grows. */
export const BIN_PAGE_SIZE = 30;

/** How many items the Bin period's run reads at a time. */
const DUE_PER_BATCH = 200;

/** The Office itself, which deletes for good what passed the Bin period. */
const THE_OFFICE: MadeBy = { author: { kind: "office" }, askedBy: null };

export interface DeleteGiven {
  readonly filesSpaceId: string;
  readonly entryId: string;
  readonly changeTag?: string;
}

export interface RestoreGiven {
  readonly filesSpaceId: string;
  readonly binItemId: string;
  /** For Restore this version: the change tag the file it goes over was read with. */
  readonly changeTag?: string;
  readonly onClash: OnClash;
}

/**
 * Narrows the bin to a folder and all below it, or to one file's items, by their ids; `name` keeps
 * the items whose name holds it, any case.
 */
export interface BinNarrowingGiven {
  readonly folderId?: string;
  readonly entryId?: string;
  readonly name?: string;
}

/** A page of the bin, newest deleted first. */
export interface BinPage {
  readonly items: readonly BinItem[];
  /** Reads on after the last item; null on the last page. */
  readonly next: string | null;
  readonly total: number;
}

/** A file's or folder's page (spec §2.17, "Versions"); `versions` newest first, none for a folder. */
export interface EntryPage {
  readonly entry: IndexedEntry;
  readonly ancestors: readonly IndexedEntry[];
  readonly versions: readonly BinItem[];
}

/**
 * The bin (spec §2.17, "The bin", "Versions"): delete into it, restore from it (Restore this version
 * too), through the write gate; delete from it for good, by a user or once the Bin period passed.
 */
@Injectable()
export class FilesSpaceBin {
  private readonly logger = new Logger(FilesSpaceBin.name);

  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly bin: FilesSpaceBinRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly filesSpaceIndex: FilesSpaceIndex,
    private readonly schedule: Schedule,
    private readonly copyGate: FilesSpaceCopyGate,
    private readonly projectSpaces: ProjectSpaceRepository,
    private readonly projectNames: ProjectNames,
    private readonly guard: ToolsFolderGuard,
  ) {}

  /**
   * Runs the Bin period's deletes now, then once a day. Started only by the service's own start,
   * never by a test app, whose database every test file shares.
   */
  start(): void {
    this.schedule.daily(BIN_PERIOD_SWEEP, async () => {
      await this.deleteDue();
    });
  }

  /** Sends a file or folder to the bin; a file's change tag, when given, is checked first. */
  async delete(given: DeleteGiven, madeBy: MadeBy): Promise<BinItem> {
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const entry = await this.writes.entryOf(filesSpace, given.entryId);
    if (entry.parentId === null) {
      throw new FilesSpaceRefused([`The root folder of ${filesSpace.name} can't be deleted.`]);
    }
    const { item, folderId } = await this.writes.write(
      { filesSpace, paths: [entry.path] },
      madeBy,
      (storage) => this.sendHeld(filesSpace, storage, entry.id, given.changeTag, madeBy),
    );
    await this.recordDeleted(item, folderId, madeBy);
    return item;
  }

  /**
   * Sends a file or folder to the bin as `delete` does, for a caller inside a write that holds its
   * path, which records it after (`recordDeleted`); answers it with the folder it was in.
   */
  async sendHeld(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    entryId: string,
    changeTag: string | undefined,
    madeBy: MadeBy,
  ): Promise<{ readonly item: BinItem; readonly folderId: string | null }> {
    const held = await this.writes.entryOf(filesSpace, entryId);
    await this.refuseProjectSpaceFolder(filesSpace, held);
    await this.guard.refuseDeleting(filesSpace, held);
    const stat = await this.writes.checkChangeTag(
      filesSpace,
      storage,
      held.path,
      held.kind === "file" ? changeTag : undefined,
    );
    if (stat === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, held.path);
    const item = await this.writes.sendToBin(
      filesSpace,
      storage,
      { entryId: held.id, kind: stat.kind, name: held.name, path: held.path, size: stat.size },
      "deleted",
      madeBy,
    );
    await this.index.removeSubtree(filesSpace.id, held.id);
    if (held.parentId !== null) {
      await this.filesSpaceIndex.afterChange(filesSpace, storage, [held.parentId]);
    }
    return { item, folderId: held.parentId };
  }

  /** Records a delete into the bin in History, then publishes it. */
  recordDeleted(item: BinItem, folderId: string | null, madeBy: MadeBy): Promise<void> {
    return this.writes.recorded(
      {
        change: "delete",
        entryId: item.entryId,
        path: item.wasAt,
        toPath: null,
        detail: { binItemId: item.id, folderId },
      },
      new FilesSpaceEntryDeletedToBin(item.filesSpaceId, item.entryId, item.wasAt, item.id, madeBy),
    );
  }

  /**
   * Refuses a folder that is a Project space, or holds one at any depth, naming its Project (spec
   * §2.17, "Project space"); what is inside a Project space can still be deleted.
   */
  private async refuseProjectSpaceFolder(filesSpace: FilesSpace, folder: IndexedEntry) {
    if (folder.kind !== "folder") return;
    let held: string | undefined;
    for (const space of await this.projectSpaces.all()) {
      if (space.filesSpaceId !== filesSpace.id) continue;
      if (space.folderEntryId === folder.id) {
        const projectName = await this.projectNameOf(space.projectId);
        throw new FilesSpaceRefused([
          `${folder.path} is the Project space of ${projectName}, so it can't be deleted. Delete what is inside it instead.`,
        ]);
      }
      const spaceFolder = await this.index.entry(filesSpace.id, space.folderEntryId);
      if (spaceFolder !== undefined && isAtOrBelow(spaceFolder.pathKey, folder.pathKey)) {
        held ??= space.projectId;
      }
    }
    if (held === undefined) return;
    const projectName = await this.projectNameOf(held);
    throw new FilesSpaceRefused([
      `${folder.path} holds the Project space of ${projectName}, so it can't be deleted.`,
    ]);
  }

  private async projectNameOf(projectId: string): Promise<string> {
    const [project] = await this.projectNames.namesOf([projectId]);
    return project?.name ?? projectId;
  }

  /**
   * Puts something in the bin back where it was, a version at its file's path now, under its id,
   * its missing folders made again, a folder's entries below it under theirs. A name already there
   * is answered by `onClash`: Replace
   * (Restore this version) sends the file there to the bin, its change tag checked when given.
   * Answers the entry put back, or null when skipped onto a name already there.
   */
  async restore(given: RestoreGiven, madeBy: MadeBy): Promise<IndexedEntry | null> {
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const found = await this.inBin(filesSpace, given.binItemId);
    // Its bin folder held as a delete for good holds it, so the two never run at once.
    const restored = await this.writes.write(
      {
        filesSpace,
        paths: [await this.restoredPath(filesSpace.id, found), binFolderOf(found.id)],
      },
      madeBy,
      async (storage) => {
        // Read again while its paths are held, so two restores of one item never both run.
        const item = await this.inBin(filesSpace, found.id);
        return this.putBack(filesSpace, storage, item, given, madeBy);
      },
    );
    if (restored === null) return null;
    await this.writes.recorded(
      {
        change: "restore",
        entryId: restored.entry.id,
        path: restored.entry.path,
        toPath: null,
        detail: {
          binItemId: found.id,
          version: found.reason === "replaced",
          folderId: restored.entry.parentId,
        },
      },
      new FilesSpaceEntryRestored(
        filesSpace.id,
        restored.entry.id,
        restored.entry.path,
        found.id,
        madeBy,
      ),
    );
    return restored.entry;
  }

  /** Deletes these items of the bin for good; a user's alone (spec §2.17, "Who may do what"). */
  async deleteForGood(
    filesSpaceId: string,
    binItemIds: readonly string[],
    madeBy: MadeBy,
  ): Promise<void> {
    refuseAnAgent(madeBy);
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const items: BinItem[] = [];
    for (const id of new Set(binItemIds)) items.push(await this.inBin(filesSpace, id));
    const deleted = await this.removeFromStorage(filesSpace, items, madeBy);
    for (const item of deleted) await this.recordDeletedForGood(item, madeBy);
  }

  /** Deletes everything in the bin for good; a user's alone. Nothing happens to an empty bin. */
  async empty(filesSpaceId: string, madeBy: MadeBy): Promise<void> {
    refuseAnAgent(madeBy);
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const items = await this.bin.inBin(filesSpace.id);
    if (items.length === 0) return;
    const deleted = await this.removeFromStorage(filesSpace, items, madeBy);
    if (deleted.length === 0) return;
    const ids = deleted.map(({ id }) => id);
    await this.writes.recorded(
      {
        change: "bin-emptied",
        entryId: null,
        path: null,
        toPath: null,
        detail: { binItemIds: ids },
      },
      new FilesSpaceBinEmptied(filesSpace.id, ids, madeBy),
    );
  }

  /**
   * One run of the Bin period (spec §2.17 Defaults, "Bin period"): deletes for good on its storage
   * each item past its delete-for-good day, keeping its record. A Files space whose storage fails
   * keeps its items for the next run. Answers how many were deleted.
   */
  async deleteDue(): Promise<number> {
    const now = this.schedule.now();
    const failed = new Set<string>();
    let deleted = 0;
    for (;;) {
      const due = await this.bin.due(now, DUE_PER_BATCH);
      const toDelete = due.filter(({ filesSpaceId }) => !failed.has(filesSpaceId));
      if (toDelete.length === 0) break;
      for (const [filesSpaceId, items] of byFilesSpace(toDelete)) {
        // A Files space being copied keeps its bin as it is until the copy ends (spec §2.17, "The copy").
        if (this.copyGate.isCopying(filesSpaceId)) {
          failed.add(filesSpaceId);
          continue;
        }
        try {
          const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
          const gone = await this.removeFromStorage(filesSpace, items, THE_OFFICE);
          for (const item of gone) await this.recordDeletedForGood(item, THE_OFFICE);
          deleted += gone.length;
        } catch (error) {
          failed.add(filesSpaceId);
          this.logger.warn(
            `What passed the Bin period in Files space ${filesSpaceId} stays in its bin until the next run: ${String(error)}`,
          );
        }
      }
      if (due.length < DUE_PER_BATCH) break;
    }
    this.logger.log(
      `Deleted ${deleted} ${deleted === 1 ? "item" : "items"} past the Bin period for good.`,
    );
    return deleted;
  }

  /**
   * A page of the bin, newest deleted first, narrowed to a folder and all below it or to one file,
   * and to the names holding `given.name`.
   */
  async page(
    filesSpaceId: string,
    given: BinNarrowingGiven,
    after: string | undefined,
  ): Promise<BinPage> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const narrowing = await this.narrowingOf(filesSpace, given);
    const cursor = after === undefined ? undefined : cursorOf(after);
    const name = given.name === undefined || given.name === "" ? undefined : given.name;
    const [items, total] = await Promise.all([
      this.bin.page(filesSpace.id, narrowing, cursor, BIN_PAGE_SIZE + 1, name),
      this.bin.count(filesSpace.id, narrowing, name),
    ]);
    const shown = items.slice(0, BIN_PAGE_SIZE);
    const last = shown.at(-1);
    return {
      items: shown,
      next: items.length > BIN_PAGE_SIZE && last !== undefined ? cursorText(last) : null,
      total,
    };
  }

  /** A file's or folder's page: the entry, the folders down to it, and a file's versions. */
  async entryPage(filesSpaceId: string, entryId: string): Promise<EntryPage> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const entry = await this.writes.entryOf(filesSpace, entryId);
    const [ancestors, versions] = await Promise.all([
      this.index.ancestors(filesSpace.id, entry.id),
      entry.kind === "file" ? this.versions(filesSpace.id, entry.id) : [],
    ]);
    return { entry, ancestors, versions };
  }

  /** A file's versions, its earlier copies in the bin, newest first; none for a folder. */
  async versions(filesSpaceId: string, entryId: string): Promise<readonly BinItem[]> {
    const narrowing: BinNarrowing = { kind: "versions", entryId };
    const versions: BinItem[] = [];
    let after: BinPageCursor | undefined;
    for (;;) {
      const page = await this.bin.page(filesSpaceId, narrowing, after, BIN_PAGE_SIZE);
      versions.push(...page);
      after = page.at(-1);
      if (page.length < BIN_PAGE_SIZE) return versions;
    }
  }

  private async putBack(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    item: BinItem,
    given: RestoreGiven,
    madeBy: MadeBy,
  ): Promise<{ readonly entry: IndexedEntry } | null> {
    if ((await storage.stat(item.binPath)) === undefined) {
      throw new FilesSpaceRefused([
        `${item.wasAt} can't be restored: its copy in the bin of ${filesSpace.name} is gone from the storage.`,
      ]);
    }
    const restoredPath = await this.restoredPath(filesSpace.id, item);
    const folderPath = parentPath(restoredPath);
    // A folder missing from the storage holds no name to ask about, so it is made first.
    if ((await storage.stat(folderPath))?.kind !== "folder") {
      await this.writes.madeFolders(filesSpace, storage, folderPath);
    }
    const landing = await this.writes.landing(
      filesSpace,
      storage,
      folderPath,
      restoredPath.slice(restoredPath.lastIndexOf("/") + 1),
      given.onClash,
      item.kind,
    );
    if (landing.kind === "skip") return null;
    if (item.kind === "folder") {
      await this.guard.refuseRestore(item, { filesSpaceId: filesSpace.id, path: landing.path });
    }
    const folder = await this.writes.madeFolders(filesSpace, storage, folderPath);
    // It keeps its id unless a file that stays holds it: a version kept beside its file by Keep
    // both is a file of its own, or the index would move the file's entry onto it.
    const holder = await this.index.entry(filesSpace.id, item.entryId);
    const keepsId =
      holder === undefined ||
      (landing.kind === "replace" && holder.pathKey === pathKey(landing.replacedPath));
    const restoredId = keepsId ? item.entryId : randomUUID();
    if (landing.kind === "replace") {
      const stat = await this.writes.checkChangeTag(
        filesSpace,
        storage,
        landing.replacedPath,
        given.changeTag,
      );
      const held = await this.writes.entryAt(filesSpace.id, landing.replacedPath);
      await this.writes.sendToBin(
        filesSpace,
        storage,
        {
          entryId: held?.id ?? randomUUID(),
          kind: "file",
          name: landing.replaced.name,
          path: landing.replacedPath,
          size: stat?.size ?? landing.replaced.size,
        },
        "replaced",
        madeBy,
      );
    }
    await storage.move(item.binPath, landing.path);
    await storage.delete(binFolderOf(item.id));
    await this.bin.remove(filesSpace.id, item.id);
    const placed: PlacedEntry[] = [
      {
        id: restoredId,
        filesSpaceId: filesSpace.id,
        parentId: folder.id,
        name: landing.name,
        path: landing.path,
        pathKey: pathKey(landing.path),
        kind: item.kind,
      },
    ];
    const idsByPath = new Map([["", restoredId]]);
    for (const below of item.entriesBelow) {
      const parentId = idsByPath.get(parentPath(below.path));
      if (parentId === undefined) continue;
      idsByPath.set(below.path, below.id);
      const path = childPath(landing.path, below.path);
      placed.push({
        id: below.id,
        filesSpaceId: filesSpace.id,
        parentId,
        name: below.path.slice(below.path.lastIndexOf("/") + 1),
        path,
        pathKey: pathKey(path),
        kind: below.kind,
      });
    }
    await this.filesSpaceIndex.afterChange(filesSpace, storage, [folder.id], placed);
    return { entry: await this.writes.entryOf(filesSpace, restoredId) };
  }

  /**
   * Where an item goes back: a version at its file's path now (spec §2.17, "Versions"), which a
   * move or rename since may have changed; anything else, or a version whose file is gone, where
   * it was.
   */
  private async restoredPath(filesSpaceId: string, item: BinItem): Promise<string> {
    if (item.reason !== "replaced") return item.wasAt;
    const file = await this.index.entry(filesSpaceId, item.entryId);
    return file?.kind === "file" ? file.path : item.wasAt;
  }

  /**
   * Deletes items from the storage, each while its path is held, and marks them deleted for good;
   * one gone from the storage already is marked too. Answers the items marked.
   */
  private async removeFromStorage(
    filesSpace: FilesSpace,
    items: readonly BinItem[],
    madeBy: MadeBy,
  ): Promise<readonly BinItem[]> {
    if (items.length === 0) return [];
    const folders = items.map(({ id }) => binFolderOf(id));
    const stillInBin = await this.writes.write(
      { filesSpace, paths: folders },
      madeBy,
      async (storage) => {
        const held: BinItem[] = [];
        for (const item of items) {
          // Read again while its folder is held: a restore meanwhile took it out of the bin.
          const now = await this.bin.get(filesSpace.id, item.id);
          if (now === undefined || now.deletedForGoodAt !== null) continue;
          const folder = binFolderOf(item.id);
          if ((await storage.stat(folder)) !== undefined) await storage.delete(folder);
          held.push(item);
        }
        return held;
      },
    );
    if (stillInBin.length === 0) return [];
    const at = this.schedule.now();
    await this.bin.markDeletedForGood(
      filesSpace.id,
      stillInBin.map(({ id }) => id),
      at,
    );
    return stillInBin.map((item) => ({ ...item, deletedForGoodAt: at }));
  }

  private async recordDeletedForGood(item: BinItem, madeBy: MadeBy): Promise<void> {
    // The folder it was in, as the index holds that path now: the bin keeps no folder's id.
    const folderId = await this.writes.folderIdAt(item.filesSpaceId, parentPath(item.wasAt));
    await this.writes.recorded(
      {
        change: "delete-for-good",
        entryId: item.entryId,
        path: item.wasAt,
        toPath: null,
        detail: { binItemId: item.id, folderId },
      },
      new FilesSpaceEntryDeletedForGood(
        item.filesSpaceId,
        item.entryId,
        item.wasAt,
        item.id,
        madeBy,
      ),
    );
  }

  /** An item in the bin now; one restored or deleted for good is none. */
  private inBin(filesSpace: FilesSpace, id: string): Promise<BinItem> {
    return this.writes.binItemOf(filesSpace, id);
  }

  private async narrowingOf(
    filesSpace: FilesSpace,
    given: BinNarrowingGiven,
  ): Promise<BinNarrowing> {
    if (given.entryId !== undefined) return { kind: "entry", entryId: given.entryId };
    if (given.folderId === undefined) return { kind: "all" };
    const folder = await this.writes.folderOf(filesSpace, given.folderId);
    return folder.path === "" ? { kind: "all" } : { kind: "below", path: folder.path };
  }
}

/** Emptying the bin and deleting from it for good are the users' alone, never an Agent's. */
function refuseAnAgent(madeBy: MadeBy): void {
  if (madeBy.author.kind === "person") {
    throw new FilesSpaceRefused([
      "Only a user empties a Files space's bin or deletes from it for good.",
    ]);
  }
}

function byFilesSpace(items: readonly BinItem[]): Map<string, BinItem[]> {
  const grouped = new Map<string, BinItem[]>();
  for (const item of items) {
    const group = grouped.get(item.filesSpaceId);
    if (group === undefined) grouped.set(item.filesSpaceId, [item]);
    else group.push(item);
  }
  return grouped;
}

/** A bin page's cursor: opaque to its reader. */
function cursorText({ deletedAt, id }: BinPageCursor): string {
  return Buffer.from(JSON.stringify([deletedAt.toISOString(), id])).toString("base64url");
}

function cursorOf(text: string): BinPageCursor {
  try {
    const read: unknown = JSON.parse(Buffer.from(text, "base64url").toString());
    if (
      Array.isArray(read) &&
      read.length === 2 &&
      typeof read[0] === "string" &&
      typeof read[1] === "string"
    ) {
      const deletedAt = new Date(read[0]);
      if (!Number.isNaN(deletedAt.getTime())) return { deletedAt, id: read[1] };
    }
  } catch {
    // Answered below.
  }
  throw new FilesSpaceRefused(["That page of the bin isn't one its listing gave."]);
}
