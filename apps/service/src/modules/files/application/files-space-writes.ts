import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Injectable, Logger } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { binFolderOf, binPathOf, deleteForGoodAt, type BinItem } from "../domain/bin-item.js";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceRefusedAsFull,
  FilesSpaceWriteSucceeded,
  type FilesSpaceChangeMade,
  type MadeBy,
} from "../domain/files-space-events.js";
import type { BinReason, EntryKind, OnClash } from "../domain/files-space-records.js";
import {
  FilesSpaceChangedSinceRead,
  FilesSpaceFileInTheWay,
  FilesSpaceFull,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import type { HistoryEntryToKeep } from "../domain/history-entry.js";
import { keepBothName } from "../domain/name-already-there.js";
import { nameKey, pathKey, pathRefusals, storedName } from "../domain/names.js";
import { OFFICE_BIN_FOLDER } from "../domain/office-folder.js";
import { FilesSpaceBinRepository } from "../ports/files-space-bin-repository.js";
import { FilesSpaceHistoryRepository } from "../ports/files-space-history-repository.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
  type PlacedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { FilesSpaceSettingsStore } from "../ports/files-space-settings-store.js";
import type {
  FilesSpaceStorage,
  StorageListing,
  StorageStat,
} from "../ports/files-space-storage.js";
import { makeOfficeFolder } from "./connection-check.js";
import { FilesSpaceChangeNotices } from "./files-space-change-notices.js";
import { FilesSpaceCopyGate } from "./files-space-copy-gate.js";
import { FilesSpaceIndex, listWhole } from "./files-space-index.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { PathLocks } from "./path-locks.js";

/** A Files space and the paths a write touches in it. */
export interface WritePlace {
  readonly filesSpace: FilesSpace;
  readonly paths: readonly string[];
  /** Only read from, as a copy's source is: let through while the Files space is being copied. */
  readonly readOnly?: boolean;
}

/**
 * Where a write lands in a folder, once a name already there is answered (spec §2.17, "A name
 * already there"): at a free name (Keep both's numbered one too), over the file there, which goes
 * to the bin first, or nowhere, skipped.
 */
export type Landing =
  | { readonly kind: "free"; readonly name: string; readonly path: string }
  | {
      readonly kind: "replace";
      readonly name: string;
      readonly path: string;
      /** The path of what is there, whose name may differ by case alone. */
      readonly replacedPath: string;
      readonly replaced: StorageListing;
    }
  | { readonly kind: "skip"; readonly path: string };

/** A file whole on its storage but not in place yet: `complete` puts it there, `abort` drops it. */
export interface StagedFile {
  complete(): Promise<unknown>;
  abort(): Promise<void>;
}

/** A file or folder as the bin takes it. */
export interface ToBin {
  readonly entryId: string;
  readonly kind: EntryKind;
  readonly name: string;
  readonly path: string;
  readonly size: number;
}

/** A change's History entry, but for what the change's event carries. */
export type HistoryOfChange = Omit<HistoryEntryToKeep, "filesSpaceId" | "madeBy" | "at">;

/**
 * The one gate every write in a Files space passes through (spec §2.17, "Two writers on one file",
 * "A name already there", "A full storage", "A Files space's History"): the writes to one path run
 * one at a time, a change tag that differs is refused, a name already there is answered, Replace
 * sends what it replaces to the bin, a full storage is refused naming the Files space, and every
 * change is recorded in History before its event is published.
 */
@Injectable()
export class FilesSpaceWrites {
  private readonly logger = new Logger(FilesSpaceWrites.name);
  private readonly locks = new PathLocks();

  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly filesSpaceIndex: FilesSpaceIndex,
    private readonly storages: FilesSpaceStorages,
    private readonly bin: FilesSpaceBinRepository,
    private readonly history: FilesSpaceHistoryRepository,
    private readonly settings: FilesSpaceSettingsStore,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
    private readonly notices: FilesSpaceChangeNotices,
    private readonly copyGate: FilesSpaceCopyGate,
  ) {}

  async filesSpaceOf(id: string): Promise<FilesSpace> {
    const filesSpace = await this.repository.get(id);
    if (filesSpace === undefined) throw FilesSpaceNotFound.filesSpace(id);
    return filesSpace;
  }

  /** A file or folder by its id, as the index holds it. */
  async entryOf(filesSpace: FilesSpace, entryId: string): Promise<IndexedEntry> {
    const entry = await this.index.entry(filesSpace.id, entryId);
    if (entry === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, entryId);
    return entry;
  }

  /** A folder by its id, the root for null. */
  async folderOf(filesSpace: FilesSpace, folderId: string | null): Promise<IndexedEntry> {
    const folder =
      folderId === null
        ? await this.index.root(filesSpace.id)
        : await this.index.entry(filesSpace.id, folderId);
    if (folder === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, folderId ?? "root");
    if (folder.kind !== "folder") {
      throw new FilesSpaceRefused([`${folder.name} is a file, not a folder.`]);
    }
    return folder;
  }

  /** Something in the Files space's bin now, by its id; one restored or deleted for good is none. */
  async binItemOf(filesSpace: FilesSpace, binItemId: string): Promise<BinItem> {
    const item = await this.bin.get(filesSpace.id, binItemId);
    if (item === undefined || item.deletedForGoodAt !== null) {
      throw new FilesSpaceNotFound(`The bin of ${filesSpace.name} holds nothing "${binItemId}".`);
    }
    return item;
  }

  /** The id of the folder the index holds at a path now, if any: where a change's path was. */
  async folderIdAt(filesSpaceId: string, folderPath: string): Promise<string | null> {
    const folder = await this.entryAt(filesSpaceId, folderPath);
    return folder?.kind === "folder" ? folder.id : null;
  }

  /** The entry the index holds at a path, if any. */
  async entryAt(filesSpaceId: string, path: string): Promise<IndexedEntry | undefined> {
    const [entry] = await this.index.atKeys(filesSpaceId, [pathKey(path)]);
    return entry;
  }

  /**
   * Runs one write on a Files space's storage, holding each path it touches, so the writes to one
   * path run one at a time. Refused while the Files space is being copied to its new storage
   * (`FilesSpaceBeingCopied`). A write the storage refuses as full is refused naming the Files space,
   * and publishes `FilesSpaceRefusedAsFull`; one that succeeds publishes `FilesSpaceWriteSucceeded`.
   */
  async write<Result>(
    place: WritePlace,
    madeBy: MadeBy,
    work: (storage: FilesSpaceStorage) => Promise<Result>,
  ): Promise<Result> {
    const result = await this.copyGate.writing([place.filesSpace.id], () =>
      this.locks.holding(lockKeys([place]), () =>
        this.refusingFull([place], madeBy, () => this.storages.withStorage(place.filesSpace, work)),
      ),
    );
    await this.succeeded([place]);
    return result;
  }

  /**
   * Reads a Files space's storage while no write touches these paths, a write under way on one
   * waited for. Never refused while the Files space is being copied, as it writes nothing.
   */
  readHolding<Result>(
    { filesSpace, paths }: WritePlace,
    work: (storage: FilesSpaceStorage) => Promise<Result>,
  ): Promise<Result> {
    return this.locks.holding(lockKeys([{ filesSpace, paths }]), () =>
      this.storages.withStorage(filesSpace, work),
    );
  }

  /**
   * Runs a write from one Files space to another, holding the paths it touches in both, both
   * storages open; the same Files space twice is opened once. A place only read from is let through
   * while its Files space is being copied.
   */
  async writeAcross<Result>(
    from: WritePlace,
    to: WritePlace,
    madeBy: MadeBy,
    work: (fromStorage: FilesSpaceStorage, toStorage: FilesSpaceStorage) => Promise<Result>,
  ): Promise<Result> {
    const written = [from, to].filter((place) => place.readOnly !== true);
    const result = await this.copyGate.writing(
      written.map((place) => place.filesSpace.id),
      () =>
        this.locks.holding(lockKeys([from, to]), () =>
          this.refusingFull([from, to], madeBy, () =>
            this.storages.withStorage(from.filesSpace, (fromStorage) =>
              from.filesSpace.id === to.filesSpace.id
                ? work(fromStorage, fromStorage)
                : this.storages.withStorage(to.filesSpace, (toStorage) =>
                    work(fromStorage, toStorage),
                  ),
            ),
          ),
        ),
    );
    await this.succeeded(written);
    return result;
  }

  /** Tells each Files space written to that a write to it succeeded, each once. */
  private async succeeded(places: readonly WritePlace[]): Promise<void> {
    const ids = new Set(
      places.filter(({ readOnly }) => readOnly !== true).map(({ filesSpace }) => filesSpace.id),
    );
    for (const id of ids) await this.events.publish(new FilesSpaceWriteSucceeded(id));
  }

  /**
   * Refuses a write over a file whose change tag isn't the one its writer read (spec §2.17, "Two
   * writers on one file"), in the spec's words; answers what is at the path. No tag given, nothing
   * is checked.
   */
  async checkChangeTag(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    path: string,
    changeTag: string | undefined,
  ): Promise<StorageStat | undefined> {
    const stat = await storage.stat(path);
    if (changeTag === undefined || stat?.kind !== "file") return stat;
    if (stat.changeTag !== changeTag) {
      throw new FilesSpaceChangedSinceRead(filesSpace.name, path, stat.modifiedAt);
    }
    return stat;
  }

  /**
   * Where a file or folder named `name` lands in the folder at `folderPath`, checked against the
   * folder's names as the name rule compares them. Refused when the path breaks the rule, and,
   * on a name already there, when `onClash` is `ask` (`FilesSpaceNameTaken`). Replace takes a file
   * alone; a folder there is answered as Keep both would.
   */
  async landing(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    folderPath: string,
    givenName: string,
    onClash: OnClash,
    kind: EntryKind,
  ): Promise<Landing> {
    const name = storedName(givenName);
    const path = childPath(folderPath, name);
    const refusals = pathRefusals(path);
    if (refusals.length > 0) throw new FilesSpaceRefused(refusals);
    const listings = await listWhole(storage, folderPath);
    const key = nameKey(name);
    const there = listings.find((listing) => nameKey(listing.name) === key);
    if (there === undefined) return { kind: "free", name, path };
    if (onClash === "ask")
      throw new FilesSpaceNameTaken(filesSpace.name, childPath(folderPath, there.name));
    if (onClash === "skip") return { kind: "skip", path };
    if (onClash === "replace" && there.kind === "file" && kind === "file") {
      return {
        kind: "replace",
        name,
        path,
        replacedPath: childPath(folderPath, there.name),
        replaced: there,
      };
    }
    const taken = new Set(listings.map((listing) => nameKey(listing.name)));
    const numbered = keepBothName(name, taken, kind);
    return { kind: "free", name: numbered, path: childPath(folderPath, numbered) };
  }

  /**
   * Sends a file or folder to the bin (spec §2.17, "The bin", "Versions"): moved on its storage
   * into `.office/bin/<bin item id>/`, under its entry's id, a folder's entries below it by theirs.
   * The caller drops it from the index when it was deleted; a replaced file's id stays with the
   * file written over it.
   */
  async sendToBin(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    what: ToBin,
    reason: BinReason,
    madeBy: MadeBy,
  ): Promise<BinItem> {
    const id = randomUUID();
    await makeOfficeFolder(storage);
    if ((await storage.stat(OFFICE_BIN_FOLDER))?.kind !== "folder") {
      await storage.makeFolder(OFFICE_BIN_FOLDER);
    }
    await storage.makeFolder(binFolderOf(id));
    const binPath = binPathOf(id, what.name);
    await storage.move(what.path, binPath);
    const deletedAt = this.schedule.now();
    const { binPeriodDays } = await this.settings.read();
    const item: BinItem = {
      id,
      entryId: what.entryId,
      filesSpaceId: filesSpace.id,
      kind: what.kind,
      name: what.name,
      wasAt: what.path,
      binPath,
      size: what.size,
      reason,
      deletedBy: madeBy.author,
      deletedFor: madeBy.askedBy,
      deletedAt,
      deleteForGoodAt: deleteForGoodAt(deletedAt, binPeriodDays),
      deletedForGoodAt: null,
      entriesBelow: what.kind === "folder" ? await this.entriesBelow(filesSpace.id, what) : [],
    };
    await this.bin.add(item);
    return item;
  }

  /**
   * Sends the file a landing replaces to the bin as a version, then runs `land`, which puts another
   * in its place; when that fails, the file is put back, so the path is never left empty. Answers
   * the id of the file replaced.
   */
  async replacing(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    { replaced, replacedPath }: Extract<Landing, { kind: "replace" }>,
    madeBy: MadeBy,
    land: () => Promise<unknown>,
  ): Promise<string> {
    const held = await this.entryAt(filesSpace.id, replacedPath);
    const entryId = held?.id ?? randomUUID();
    const item = await this.sendToBin(
      filesSpace,
      storage,
      { entryId, kind: "file", name: replaced.name, path: replacedPath, size: replaced.size },
      "replaced",
      madeBy,
    );
    try {
      await land();
    } catch (error) {
      await this.putBack(filesSpace, storage, item);
      throw error;
    }
    return entryId;
  }

  /** One that can't be put back, as its storage is away or its name was taken, stays in the bin. */
  private async putBack(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    item: BinItem,
  ): Promise<void> {
    try {
      await storage.move(item.binPath, item.wasAt);
      await this.bin.remove(filesSpace.id, item.id);
      await storage.delete(binFolderOf(item.id));
    } catch (error) {
      this.logger.warn(
        `${item.wasAt} in ${filesSpace.name}, whose replacing failed, wasn't put back cleanly from the bin: ${String(error)}`,
      );
    }
  }

  /**
   * Puts a file in place at a landing: `stage` writes it beside its name first, so a storage that
   * is full or goes away leaves what is there; then Replace sends the file there to the bin, and
   * the file written keeps its id. Then reads its folder again into the index; answers the file's
   * entry and whether it replaced.
   */
  async landFile(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    folder: IndexedEntry,
    landing: Exclude<Landing, { kind: "skip" }>,
    madeBy: MadeBy,
    stage: () => Promise<StagedFile>,
  ): Promise<{ readonly entry: IndexedEntry; readonly replaced: boolean }> {
    const staged = await stage();
    let keptId: string | undefined;
    try {
      if (landing.kind === "replace") {
        keptId = await this.replacing(filesSpace, storage, landing, madeBy, () =>
          staged.complete(),
        );
      } else {
        await staged.complete();
      }
    } catch (error) {
      await staged.abort().catch(() => undefined);
      throw error;
    }
    const placed: PlacedEntry[] =
      keptId === undefined
        ? []
        : [
            {
              id: keptId,
              filesSpaceId: filesSpace.id,
              parentId: folder.id,
              name: landing.name,
              path: landing.path,
              pathKey: pathKey(landing.path),
              kind: "file",
            },
          ];
    await this.filesSpaceIndex.afterChange(filesSpace, storage, [folder.id], placed);
    const entry = await this.entryAt(filesSpace.id, landing.path);
    if (entry === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, landing.path);
    return { entry, replaced: landing.kind === "replace" };
  }

  /** Stages a small file whole for a path, as one part. */
  async stageWhole(
    storage: FilesSpaceStorage,
    path: string,
    content: Uint8Array,
  ): Promise<StagedFile> {
    const token = await storage.beginWrite(path, {
      mode: "if-free",
      size: content.length,
      partSize: Math.max(content.length, 1),
    });
    try {
      const sent = await storage.writePart(token, 1, Readable.from([Buffer.from(content)]));
      return {
        complete: () => storage.completeWrite(sent),
        abort: () => storage.abortWrite(sent),
      };
    } catch (error) {
      await storage.abortWrite(token).catch(() => undefined);
      throw error;
    }
  }

  /**
   * The folder at `folderPath`, made with each missing folder above it (a restore's), each new
   * one in the index under an id of its own; answers the folder's entry.
   */
  async madeFolders(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    folderPath: string,
  ): Promise<IndexedEntry> {
    const root = await this.folderOf(filesSpace, null);
    if (folderPath === "") return root;
    return (await this.foldersDown(filesSpace, storage, root, folderPath.split("/"))).folder;
  }

  /**
   * The folder down `names` from `from`, each compared as the name rule compares names and each
   * missing one made; answers it with the folders made. `from` is there on the storage.
   */
  async foldersDown(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    from: IndexedEntry,
    names: readonly string[],
  ): Promise<{ readonly folder: IndexedEntry; readonly made: readonly IndexedEntry[] }> {
    let folder = from;
    const made: IndexedEntry[] = [];
    for (const name of names) {
      const path = childPath(folder.path, name);
      const held = await this.folderThere(filesSpace, storage, folder, path);
      if (held !== undefined) {
        folder = held;
        continue;
      }
      await storage.makeFolder(path);
      const placed: PlacedEntry = {
        id: randomUUID(),
        filesSpaceId: filesSpace.id,
        parentId: folder.id,
        name,
        path,
        pathKey: pathKey(path),
        kind: "folder",
      };
      await this.filesSpaceIndex.afterChange(filesSpace, storage, [folder.id], [placed]);
      folder = await this.entryOf(filesSpace, placed.id);
      made.push(folder);
    }
    return { folder, made };
  }

  /** The folder at a path in `parent`, its parent read again when the index and the storage differ. */
  private async folderThere(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    parent: IndexedEntry,
    path: string,
  ): Promise<IndexedEntry | undefined> {
    let held = await this.entryAt(filesSpace.id, path);
    if (held === undefined || (await storage.stat(held.path))?.kind !== held.kind) {
      await this.filesSpaceIndex.afterChange(filesSpace, storage, [parent.id]);
      held = await this.entryAt(filesSpace.id, path);
    }
    if (held?.kind === "file") {
      throw new FilesSpaceFileInTheWay(filesSpace.name, held.path);
    }
    return held;
  }

  /**
   * Records a change in its Files space's History, then publishes its event and tells the modules
   * that hear of changes (`FilesSpaceChangeNotices`), such as Work for the work's History.
   */
  async recorded(history: HistoryOfChange, event: FilesSpaceChangeMade): Promise<void> {
    const at = this.schedule.now();
    await this.history.add({
      ...history,
      filesSpaceId: event.filesSpaceId,
      madeBy: event.madeBy,
      at,
    });
    await this.events.publish(event);
    await this.notices.notify({
      filesSpaceId: event.filesSpaceId,
      change: history.change,
      entryId: history.entryId,
      path: history.path,
      toPath: history.toPath,
      madeBy: event.madeBy,
      at,
    });
  }

  /** The files and folders below a folder, by their ids and paths from it, as the index holds them. */
  private async entriesBelow(
    filesSpaceId: string,
    folder: ToBin,
  ): Promise<BinItem["entriesBelow"]> {
    const below: BinItem["entriesBelow"][number][] = [];
    const folders = [{ id: folder.entryId, path: "" }];
    for (let next = folders.shift(); next !== undefined; next = folders.shift()) {
      for (const child of await this.index.children(filesSpaceId, next.id)) {
        const path = childPath(next.path, child.name);
        below.push({ id: child.id, path, kind: child.kind, size: child.size });
        if (child.kind === "folder") folders.push({ id: child.id, path });
      }
    }
    return below;
  }

  private async refusingFull<Result>(
    places: readonly WritePlace[],
    madeBy: MadeBy,
    work: () => Promise<Result>,
  ): Promise<Result> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof FilesSpaceStorageFailure) || error.kind !== "full") throw error;
      const place =
        places.find(({ filesSpace }) => filesSpace.id === error.filesSpaceId) ?? places[0];
      const path = place?.paths[0] ?? "";
      await this.events.publish(
        new FilesSpaceRefusedAsFull(error.filesSpaceId, error.filesSpaceName, path, madeBy),
      );
      throw new FilesSpaceFull(error.filesSpaceName, error.storageMessage);
    }
  }
}

/** A child's path in a folder; the root's children have no `/` before them. */
export function childPath(folderPath: string, name: string): string {
  return folderPath === "" ? name : `${folderPath}/${name}`;
}

/** The folder a path is in; the root's for a name at the root. */
export function parentPath(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

function lockKeys(places: readonly WritePlace[]): string[] {
  return places.flatMap(({ filesSpace, paths }) =>
    paths.map((path) => `${filesSpace.id}\u0000${pathKey(path)}`),
  );
}
