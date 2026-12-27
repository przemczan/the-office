import { randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { FilesSpace } from "../domain/files-space.js";
import {
  FilesSpaceFolderChanged,
  FilesSpaceRescanned,
  type MadeBy,
} from "../domain/files-space-events.js";
import type { EntryKind, NameProblem } from "../domain/files-space-records.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { childKeys } from "../domain/index-keys.js";
import { nameProblems, pathProblems } from "../domain/names.js";
import { OFFICE_FOLDER } from "../domain/office-folder.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { FileKinds, type FileKind } from "../ports/file-kinds.js";
import {
  FilesSpaceIndexRepository,
  type EntryToKeep,
  type FolderPageCursor,
  type IndexedEntry,
  type PlacedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import type { FilesSpaceStorage, StorageListing } from "../ports/files-space-storage.js";
import { refuseUnmounted } from "./connection-check.js";
import { FilesSpaceStorages } from "./files-space-storages.js";

/** How many entries a folder's page holds unless its caller asks for another size. */
export const FOLDER_PAGE_SIZE = 100;

/** How much of a file is read to judge it, as an Attachment's binary test reads it. */
export const JUDGED_BYTES = 8 * 1024;

/** How many files of one folder are judged at once. */
const JUDGED_AT_ONCE = 8;

/**
 * A page of a folder: the folder, its ancestors from the root down to its parent, its entries
 * (folders first, then by name as the name rule compares them) and the cursor of the next page,
 * null on the last.
 */
export interface FolderPage {
  readonly folder: IndexedEntry;
  readonly ancestors: readonly IndexedEntry[];
  readonly entries: readonly IndexedEntry[];
  readonly next: string | null;
}

/**
 * The index of each Files space (spec §2.17, "The index"): read whole as it is added and on
 * Rescan, and a folder again whenever it is listed. A path still there keeps its entry's id; a
 * file is judged again only when it is new or its size or modified time changed. `.office/` is left
 * out.
 */
@Injectable()
export class FilesSpaceIndex {
  constructor(
    private readonly index: FilesSpaceIndexRepository,
    private readonly repository: FilesSpaceRepository,
    private readonly storages: FilesSpaceStorages,
    private readonly fileKinds: FileKinds,
    private readonly events: EventBus,
  ) {}

  /**
   * Reads the whole Files space from `storage` into the index, a folder at a time, each folder's
   * entries written as one batch. The caller holds the storage: adding a Files space opens it
   * itself, Rescan through `withStorage`.
   */
  async readWhole(filesSpace: FilesSpace, storage: FilesSpaceStorage): Promise<void> {
    const folders: IndexedEntry[] = [await this.index.keepRoot(filesSpace.id, randomUUID())];
    for (let folder = folders.shift(); folder !== undefined; folder = folders.shift()) {
      const { children } = await this.readFolder(filesSpace, folder, storage);
      for (const child of children) {
        if (child.kind === "folder") folders.push({ ...child, itemCount: null });
      }
    }
  }

  /** Rescan (spec §2.17, "Files written outside The Office"): reads it whole again. */
  async rescan(filesSpaceId: string, madeBy: MadeBy): Promise<FilesSpace> {
    const filesSpace = await this.filesSpaceOf(filesSpaceId);
    await this.storages.withStorage(filesSpace, (storage) => this.readWhole(filesSpace, storage));
    await this.events.publish(new FilesSpaceRescanned(filesSpace.id, filesSpace.name, madeBy));
    return (await this.repository.get(filesSpaceId)) ?? filesSpace;
  }

  /**
   * Reads one folder again from the storage and answers its entry as it is then; publishes
   * `FilesSpaceFolderChanged` when its entries changed. A folder no longer in the storage leaves
   * the index, with all below it, and is answered as not found, unless its disk may not be mounted.
   */
  async refreshFolder(filesSpace: FilesSpace, folderId: string): Promise<IndexedEntry> {
    const folder = await this.folderOf(filesSpace, folderId);
    let changed: boolean;
    try {
      ({ changed } = await this.storages.withStorage(filesSpace, (storage) =>
        this.readFolder(filesSpace, folder, storage).catch(async (error: unknown) => {
          if (isNotFound(error)) await refuseUnmounted(filesSpace, storage);
          throw error;
        }),
      ));
    } catch (error) {
      if (!isNotFound(error)) throw error;
      if (folder.parentId === null) throw error;
      await this.forget(filesSpace, folder);
      throw FilesSpaceNotFound.entry(filesSpace.name, folder.id);
    }
    if (changed) await this.events.publish(new FilesSpaceFolderChanged(filesSpace.id, folder.id));
    return (await this.index.entry(filesSpace.id, folder.id)) ?? folder;
  }

  /** Drops a folder the storage no longer has from the index, with all below it. */
  async forget(filesSpace: FilesSpace, folder: IndexedEntry): Promise<void> {
    await this.index.removeSubtree(filesSpace.id, folder.id);
    if (folder.parentId !== null) {
      await this.events.publish(new FilesSpaceFolderChanged(filesSpace.id, folder.parentId));
    }
  }

  /**
   * Brings the index up to a change The Office made on `storage`: puts each placed entry under the
   * id it keeps, then reads each folder given again, and each placed folder with everything below
   * it, publishing `FilesSpaceFolderChanged` for each folder whose entries changed. The caller
   * holds the storage, inside the write.
   */
  async afterChange(
    filesSpace: FilesSpace,
    storage: FilesSpaceStorage,
    folderIds: readonly string[],
    placed: readonly PlacedEntry[] = [],
  ): Promise<void> {
    for (const entry of placed) await this.index.place(entry);
    const placedFolders = placed.filter(({ kind }) => kind === "folder").map(({ id }) => id);
    const read = new Set<string>();
    const changedFolders = new Set<string>();
    const toRead = [
      ...folderIds.map((id) => ({ id, deep: false })),
      ...placedFolders.map((id) => ({ id, deep: true })),
    ];
    for (let next = toRead.shift(); next !== undefined; next = toRead.shift()) {
      if (read.has(next.id)) continue;
      read.add(next.id);
      const folder = await this.index.entry(filesSpace.id, next.id);
      if (folder?.kind !== "folder") continue;
      const { children, changed } = await this.readFolder(filesSpace, folder, storage);
      if (changed) changedFolders.add(folder.id);
      if (next.deep) {
        toRead.push(
          ...children.filter(({ kind }) => kind === "folder").map(({ id }) => ({ id, deep: true })),
        );
      }
    }
    for (const folderId of changedFolders) {
      await this.events.publish(new FilesSpaceFolderChanged(filesSpace.id, folderId));
    }
  }

  /**
   * A page of a folder (`folderId` null for the root). The first page reads the folder again from
   * the storage first, so changes written outside The Office show; later pages read the index the
   * first one refreshed. While the storage fails, the listing fails naming the Files space, as
   * every read of an Unreachable Files space does (spec §2.17, "Connection check"); only search
   * reads the index alone.
   */
  async folderPage(
    filesSpaceId: string,
    folderId: string | null,
    after?: string,
    limit = FOLDER_PAGE_SIZE,
  ): Promise<FolderPage> {
    const filesSpace = await this.filesSpaceOf(filesSpaceId);
    const held =
      folderId === null
        ? await this.index.root(filesSpaceId)
        : await this.folderOf(filesSpace, folderId);
    if (held === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, "root");
    const folder = after === undefined ? await this.refreshFolder(filesSpace, held.id) : held;
    const [page, ancestors] = await Promise.all([
      this.heldPage(filesSpaceId, folder.id, after, limit),
      this.index.ancestors(filesSpaceId, folder.id),
    ]);
    return { folder, ancestors, ...page };
  }

  /** A page of a folder's entries as the index holds them, for a caller that read it again itself. */
  async heldPage(
    filesSpaceId: string,
    folderId: string,
    after?: string,
    limit = FOLDER_PAGE_SIZE,
  ): Promise<Pick<FolderPage, "entries" | "next">> {
    const cursor = after === undefined ? undefined : cursorOf(after);
    const page = await this.index.folderPage(filesSpaceId, folderId, cursor, limit);
    return {
      entries: page.entries,
      next: page.next === undefined ? null : cursorText(page.next),
    };
  }

  private async readFolder(
    filesSpace: FilesSpace,
    folder: IndexedEntry,
    storage: FilesSpaceStorage,
  ): Promise<{ readonly children: readonly EntryToKeep[]; readonly changed: boolean }> {
    const listings = (await listWhole(storage, folder.path)).filter(
      (listing) => folder.path !== "" || listing.name !== OFFICE_FOLDER,
    );
    const held = await this.index.children(filesSpace.id, folder.id);
    const listed = new Set(listings.map(({ name }) => name));
    if (held.some(({ name }) => !listed.has(name))) await refuseUnmounted(filesSpace, storage);
    const heldByName = new Map(held.map((entry) => [entry.name, entry]));
    const keys = childKeys(
      folder.pathKey,
      listings.map(({ name }) => ({ name, heldKey: heldByName.get(name)?.pathKey })),
    );
    const read = await inBatches(
      listings.map((listing, at) => ({ listing, key: keys[at] })),
      JUDGED_AT_ONCE,
      ({ listing, key }) =>
        this.entryOf(storage, filesSpace.id, folder, listing, heldByName.get(listing.name), {
          key: key?.key ?? "",
          clash: key?.clash ?? false,
        }),
    );
    const children = read.filter((entry) => entry !== undefined);
    const changed = !sameEntries(held, children);
    if (changed) {
      const seen = new Set(held.map(({ id }) => id));
      await this.index.replaceFolder(filesSpace.id, folder.id, children, seen);
    }
    return { children, changed };
  }

  /** The entry a listing makes; undefined for a file gone before it was judged. */
  private async entryOf(
    storage: FilesSpaceStorage,
    filesSpaceId: string,
    folder: IndexedEntry,
    listing: StorageListing,
    held: IndexedEntry | undefined,
    { key, clash }: { readonly key: string; readonly clash: boolean },
  ): Promise<EntryToKeep | undefined> {
    const path = folder.path === "" ? listing.name : `${folder.path}/${listing.name}`;
    const kept = held?.kind === listing.kind ? held : undefined;
    const problems: NameProblem[] = [
      ...nameProblems(listing.name),
      ...(pathProblems(path).includes("path-too-long") ? (["path-too-long"] as const) : []),
      ...(listing.notUtf8 ? (["not-utf-8"] as const) : []),
      ...(clash ? (["same-name-but-case"] as const) : []),
    ];
    const entry = {
      id: kept?.id ?? randomUUID(),
      filesSpaceId,
      parentId: folder.id,
      name: listing.name,
      path,
      pathKey: key,
      nameProblems: problems,
    };
    if (listing.kind === "folder") {
      return {
        ...entry,
        kind: "folder",
        size: 0,
        modifiedAt: listing.modifiedAt,
        changeTag: null,
        mediaType: null,
        text: null,
      };
    }
    if (
      kept !== undefined &&
      kept.changeTag !== null &&
      kept.size === listing.size &&
      timeOf(kept.modifiedAt) === timeOf(listing.modifiedAt)
    ) {
      return {
        ...entry,
        kind: "file",
        size: listing.size,
        modifiedAt: listing.modifiedAt,
        changeTag: kept.changeTag,
        mediaType: kept.mediaType,
        text: kept.text,
      };
    }
    const stat = await storage.stat(path);
    if (stat?.kind !== "file") return undefined;
    const { mediaType, text } = await judgeFile(
      this.fileKinds,
      storage,
      path,
      listing.name,
      stat.size,
    );
    return {
      ...entry,
      kind: "file",
      size: stat.size,
      modifiedAt: stat.modifiedAt ?? listing.modifiedAt,
      changeTag: stat.changeTag,
      mediaType,
      text,
    };
  }

  private async filesSpaceOf(id: string): Promise<FilesSpace> {
    const filesSpace = await this.repository.get(id);
    if (filesSpace === undefined) throw FilesSpaceNotFound.filesSpace(id);
    return filesSpace;
  }

  private async folderOf(filesSpace: FilesSpace, folderId: string): Promise<IndexedEntry> {
    const folder = await this.index.entry(filesSpace.id, folderId);
    if (folder === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, folderId);
    if (folder.kind !== "folder") {
      throw new FilesSpaceRefused([`${folder.name} is a file, not a folder.`]);
    }
    return folder;
  }
}

/** Every entry of a folder, page after page. */
export async function listWhole(
  storage: FilesSpaceStorage,
  path: string,
): Promise<StorageListing[]> {
  const listings: StorageListing[] = [];
  let cursor: string | undefined;
  do {
    const page = await storage.list(path, cursor);
    listings.push(...page.entries);
    cursor = page.cursor ?? undefined;
  } while (cursor !== undefined);
  return listings;
}

/**
 * A file's kind, judged by its name and its first `JUDGED_BYTES`, as the index judges every file
 * and an Attachment's binary test reads it.
 */
export async function judgeFile(
  fileKinds: FileKinds,
  storage: FilesSpaceStorage,
  path: string,
  name: string,
  size: number,
): Promise<FileKind> {
  const firstBytes =
    size === 0
      ? new Uint8Array()
      : await firstBytesOf(
          await storage.read(path, { start: 0, end: Math.min(size, JUDGED_BYTES) - 1 }),
        );
  return fileKinds.judge(name, firstBytes, size <= JUDGED_BYTES);
}

/** At most `JUDGED_BYTES` of a stream, which is then let go. */
async function firstBytesOf(stream: Readable): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk as Uint8Array);
    chunks.push(bytes);
    length += bytes.length;
    if (length >= JUDGED_BYTES) break;
  }
  stream.destroy();
  return Buffer.concat(chunks).subarray(0, JUDGED_BYTES);
}

/** Runs `work` on each item, `atOnce` at a time, answering in the items' order. */
async function inBatches<Item, Result>(
  items: readonly Item[],
  atOnce: number,
  work: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = [];
  for (let start = 0; start < items.length; start += atOnce) {
    results.push(...(await Promise.all(items.slice(start, start + atOnce).map(work))));
  }
  return results;
}

function isNotFound(error: unknown): boolean {
  return error instanceof StorageFailure && error.kind === "not-found";
}

function timeOf(date: Date | null): number | null {
  return date === null ? null : date.getTime();
}

/** Whether a folder's entries as held are the ones read, field by field. */
function sameEntries(held: readonly IndexedEntry[], read: readonly EntryToKeep[]): boolean {
  if (held.length !== read.length) return false;
  const heldById = new Map(held.map((entry) => [entry.id, entry]));
  return read.every((entry) => {
    const was = heldById.get(entry.id);
    return (
      was !== undefined &&
      was.parentId === entry.parentId &&
      was.name === entry.name &&
      was.path === entry.path &&
      was.pathKey === entry.pathKey &&
      was.kind === entry.kind &&
      was.size === entry.size &&
      timeOf(was.modifiedAt) === timeOf(entry.modifiedAt) &&
      was.changeTag === entry.changeTag &&
      was.mediaType === entry.mediaType &&
      was.text === entry.text &&
      was.nameProblems.join() === entry.nameProblems.join()
    );
  });
}

const ENTRY_KINDS: readonly EntryKind[] = ["folder", "file"];

/** A folder page's cursor as the listing answers it: opaque to its reader. */
function cursorText(cursor: FolderPageCursor): string {
  return Buffer.from(JSON.stringify([cursor.kind, cursor.pathKey])).toString("base64url");
}

function cursorOf(text: string): FolderPageCursor {
  try {
    const read: unknown = JSON.parse(Buffer.from(text, "base64url").toString());
    if (
      Array.isArray(read) &&
      read.length === 2 &&
      ENTRY_KINDS.includes(read[0] as EntryKind) &&
      typeof read[1] === "string"
    ) {
      return { kind: read[0] as EntryKind, pathKey: read[1] };
    }
  } catch {
    // Answered below.
  }
  throw new FilesSpaceRefused(["That page of the folder isn't one its listing gave."]);
}
