import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { CredentialShown } from "../domain/credential-mask.js";
import type { FilesSpace } from "../domain/files-space.js";
import type { CredentialPlace } from "../domain/files-space-records.js";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import {
  DEFAULT_FILES_SPACE_SETTINGS,
  type FilesSpaceSettings,
} from "../domain/files-space-settings.js";
import { nameWords } from "../domain/name-search-words.js";
import { StorageFailure } from "../domain/storage-failure.js";
import type { StorageIdentity } from "../domain/storage-place.js";
import { FileKinds, type FileKind } from "./file-kinds.js";
import {
  FilesSpaceIndexRepository,
  type EntryToKeep,
  type FolderPageCursor,
  type FolderTotals,
  type IndexedEntry,
  type IndexFolderPage,
  type PlacedEntry,
} from "./files-space-index-repository.js";
import { FilesSpaceRepository, type FilesSpaceRecordChange } from "./files-space-repository.js";
import { FilesSpaceSettingsStore } from "./files-space-settings-store.js";
import {
  FilesSpaceStorage,
  type ByteRange,
  type SpaceLeft,
  type StorageListing,
  type StorageListPage,
  type StorageStat,
  type WriteStart,
  type WriteToken,
} from "./files-space-storage.js";
import { ProjectFolders } from "./project-folders.js";
import type { ProjectSpaceRepositoryForTests } from "./project-spaces.fixtures.js";
import type { StorageCredential, StorageCredentials } from "../domain/storage-credential.js";
import { StorageAdapters, type StoragePlace } from "./storage-adapters.js";

/** The Files spaces in memory, credentials by place beside them. */
export class FilesSpaceRepositoryForTests extends FilesSpaceRepository {
  readonly filesSpaces = new Map<string, FilesSpace>();
  readonly storedCredentials = new Map<string, Record<string, StorageCredential>>();
  /** Whatever other rows the Files space had, as `remove` forgets them: the index's among them. */
  readonly removed: string[] = [];

  constructor(
    private readonly index?: FilesSpaceIndexRepositoryForTests,
    private readonly projectSpaces?: ProjectSpaceRepositoryForTests,
  ) {
    super();
  }

  add(filesSpace: FilesSpace, credentials: StorageCredentials): Promise<void> {
    this.filesSpaces.set(filesSpace.id, filesSpace);
    this.storedCredentials.set(`${filesSpace.id}/current`, withValues(credentials));
    return Promise.resolve();
  }

  get(id: string): Promise<FilesSpace | undefined> {
    const filesSpace = this.filesSpaces.get(id);
    return Promise.resolve(filesSpace && this.withCredentialsSet(filesSpace));
  }

  list(): Promise<readonly FilesSpace[]> {
    return Promise.resolve(
      [...this.filesSpaces.values()]
        .map((filesSpace) => this.withCredentialsSet(filesSpace))
        .toSorted((one, other) => one.name.localeCompare(other.name)),
    );
  }

  async update<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
  ): Promise<Result | undefined> {
    const filesSpace = await this.get(id);
    if (filesSpace === undefined) return undefined;
    const result = change(filesSpace);
    if (result !== undefined) this.filesSpaces.set(id, result.filesSpace);
    return result;
  }

  remove(id: string): Promise<readonly string[]> {
    this.filesSpaces.delete(id);
    for (const place of ["current", "new"]) this.storedCredentials.delete(`${id}/${place}`);
    this.index?.forget(id);
    this.removed.push(id);
    return Promise.resolve(this.projectSpaces?.forgetIn(id) ?? []);
  }

  async updateWithCredentials<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
    credentials: StorageCredentials,
  ): Promise<Result | undefined> {
    const result = await this.update(id, change);
    if (result === undefined) return undefined;
    await this.storeCredentials(id, "current", credentials);
    return { ...result, filesSpace: (await this.get(id)) ?? result.filesSpace };
  }

  async updateReplacingCredentials<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
    credentials: StorageCredentials,
  ): Promise<Result | undefined> {
    const result = await this.update(id, change);
    if (result === undefined) return undefined;
    this.storedCredentials.set(`${id}/current`, withValues(credentials));
    return { ...result, filesSpace: (await this.get(id)) ?? result.filesSpace };
  }

  everyCredential(): Promise<readonly CredentialShown[]> {
    return Promise.resolve(
      [...this.storedCredentials].flatMap(([key, credentials]) => {
        const filesSpace = this.filesSpaces.get(key.slice(0, key.indexOf("/")));
        if (filesSpace === undefined) return [];
        return Object.entries(credentials).map(([field, credential]) => ({
          filesSpaceName: filesSpace.name,
          field: field as CredentialShown["field"],
          credential,
        }));
      }),
    );
  }

  credentials(id: string, place: CredentialPlace): Promise<StorageCredentials> {
    return Promise.resolve({ ...this.storedCredentials.get(`${id}/${place}`) });
  }

  storeCredentials(
    id: string,
    place: CredentialPlace,
    credentials: StorageCredentials,
  ): Promise<void> {
    const key = `${id}/${place}`;
    this.storedCredentials.set(key, {
      ...this.storedCredentials.get(key),
      ...withValues(credentials),
    });
    return Promise.resolve();
  }

  private withCredentialsSet(filesSpace: FilesSpace): FilesSpace {
    const set = Object.keys(this.storedCredentials.get(`${filesSpace.id}/current`) ?? {});
    return { ...filesSpace, credentialsSet: set as FilesSpace["credentialsSet"] };
  }
}

function withValues(credentials: StorageCredentials): Record<string, StorageCredential> {
  return Object.fromEntries(
    Object.entries(credentials).filter(
      (entry): entry is [string, StorageCredential] => entry[1] !== undefined,
    ),
  );
}

/** The index in memory, by the table's rules: one entry per key in each Files space. */
export class FilesSpaceIndexRepositoryForTests extends FilesSpaceIndexRepository {
  readonly entries = new Map<string, EntryToKeep>();
  /** How many `replaceFolder` calls wrote, for tests of what a refresh writes. */
  replacements = 0;

  root(filesSpaceId: string): Promise<IndexedEntry | undefined> {
    const root = this.of(filesSpaceId).find((entry) => entry.parentId === null);
    return Promise.resolve(root && this.listed(root));
  }

  async keepRoot(filesSpaceId: string, id: string): Promise<IndexedEntry> {
    const held = await this.root(filesSpaceId);
    if (held !== undefined) return held;
    const root: EntryToKeep = {
      id,
      filesSpaceId,
      parentId: null,
      name: "",
      path: "",
      kind: "folder",
      size: 0,
      modifiedAt: null,
      changeTag: null,
      mediaType: null,
      text: null,
      nameProblems: [],
      pathKey: "",
    };
    this.entries.set(id, root);
    return this.listed(root);
  }

  entry(filesSpaceId: string, id: string): Promise<IndexedEntry | undefined> {
    const entry = this.entries.get(id);
    return Promise.resolve(entry?.filesSpaceId === filesSpaceId ? this.listed(entry) : undefined);
  }

  entryAnywhere(id: string): Promise<IndexedEntry | undefined> {
    const entry = this.entries.get(id);
    return Promise.resolve(entry && this.listed(entry));
  }

  entriesAnywhere(ids: readonly string[]): Promise<IndexedEntry[]> {
    return Promise.resolve(
      [...new Set(ids)].flatMap((id) => {
        const entry = this.entries.get(id);
        return entry === undefined ? [] : [this.listed(entry)];
      }),
    );
  }

  idsBelow(filesSpaceId: string, id: string): Promise<string[]> {
    const entry = this.entries.get(id);
    if (entry?.filesSpaceId !== filesSpaceId || entry.kind !== "folder") return Promise.resolve([]);
    const below =
      entry.pathKey === ""
        ? this.of(filesSpaceId).filter((each) => each.id !== entry.id)
        : this.below(entry);
    return Promise.resolve(below.map((each) => each.id));
  }

  async totalsBelow(filesSpaceId: string, folderId: string): Promise<FolderTotals> {
    const files = (await this.idsBelow(filesSpaceId, folderId)).flatMap((id) => {
      const entry = this.entries.get(id);
      return entry?.kind === "file" ? [entry.size] : [];
    });
    return { files: files.length, bytes: files.reduce((sum, size) => sum + size, 0) };
  }

  async emptyFolders(filesSpaceId: string, folderId: string): Promise<string[]> {
    return [folderId, ...(await this.idsBelow(filesSpaceId, folderId))].filter(
      (id) =>
        this.entries.get(id)?.kind === "folder" && this.childrenOf(filesSpaceId, id).length === 0,
    );
  }

  atKeys(filesSpaceId: string, pathKeys: readonly string[]): Promise<IndexedEntry[]> {
    const keys = new Set(pathKeys);
    return Promise.resolve(
      this.of(filesSpaceId)
        .filter((entry) => keys.has(entry.pathKey))
        .map((entry) => this.listed(entry)),
    );
  }

  children(filesSpaceId: string, folderId: string): Promise<IndexedEntry[]> {
    return Promise.resolve(this.childrenOf(filesSpaceId, folderId).map((e) => this.listed(e)));
  }

  folderPage(
    filesSpaceId: string,
    folderId: string,
    after: FolderPageCursor | undefined,
    limit: number,
  ): Promise<IndexFolderPage> {
    const sorted = this.childrenOf(filesSpaceId, folderId).toSorted(byFolderPage);
    const start =
      after === undefined ? 0 : sorted.filter((e) => byFolderPage(e, after) <= 0).length;
    const read = sorted.slice(start, start + limit + 1);
    const entries = read.slice(0, limit).map((entry) => this.listed(entry));
    const last = entries.at(-1);
    return Promise.resolve({
      entries,
      next: read.length > limit && last ? { kind: last.kind, pathKey: last.pathKey } : undefined,
    });
  }

  ancestors(filesSpaceId: string, id: string): Promise<IndexedEntry[]> {
    const ancestors: IndexedEntry[] = [];
    let parentId = this.entries.get(id)?.parentId ?? null;
    while (parentId !== null) {
      const parent = this.entries.get(parentId);
      if (parent === undefined || parent.filesSpaceId !== filesSpaceId) break;
      ancestors.unshift(this.listed(parent));
      parentId = parent.parentId;
    }
    return Promise.resolve(ancestors);
  }

  replaceFolder(
    filesSpaceId: string,
    folderId: string,
    given: readonly EntryToKeep[],
    seen?: ReadonlySet<string>,
  ): Promise<void> {
    this.replacements += 1;
    const heldNow = this.childrenOf(filesSpaceId, folderId);
    const stillHeld = new Set(heldNow.map(({ id }) => id));
    const movedInKeys = new Set(
      heldNow.filter(({ id }) => seen !== undefined && !seen.has(id)).map((row) => row.pathKey),
    );
    const children = given.filter(
      ({ id, pathKey }) =>
        seen === undefined || (seen.has(id) ? stillHeld.has(id) : !movedInKeys.has(pathKey)),
    );
    const kept = new Set(children.map((child) => child.id));
    for (const held of heldNow) {
      if (!kept.has(held.id) && (seen === undefined || seen.has(held.id))) this.dropSubtree(held);
    }
    for (const child of children) {
      const held = this.entries.get(child.id);
      if (held !== undefined && held.pathKey !== child.pathKey) {
        for (const below of this.below(held)) {
          this.entries.set(below.id, {
            ...below,
            pathKey: child.pathKey + below.pathKey.slice(held.pathKey.length),
          });
        }
      }
      this.entries.set(child.id, child);
    }
    const keys = this.of(filesSpaceId).map((entry) => entry.pathKey);
    if (new Set(keys).size !== keys.length) {
      return Promise.reject(new Error("Two entries of one Files space share a key."));
    }
    return Promise.resolve();
  }

  place(entry: PlacedEntry): Promise<void> {
    const held = this.entries.get(entry.id);
    const inPlace = held?.filesSpaceId === entry.filesSpaceId && held.pathKey === entry.pathKey;
    if (!inPlace) {
      const there = this.of(entry.filesSpaceId).find((each) => each.pathKey === entry.pathKey);
      if (there !== undefined) this.dropSubtree(there);
    }
    if (held === undefined) {
      this.entries.set(entry.id, {
        ...entry,
        size: 0,
        modifiedAt: null,
        changeTag: null,
        mediaType: null,
        text: null,
        nameProblems: [],
      });
      return Promise.resolve();
    }
    for (const below of this.below(held)) {
      this.entries.set(below.id, {
        ...below,
        filesSpaceId: entry.filesSpaceId,
        path: entry.path + below.path.slice(held.path.length),
        pathKey: entry.pathKey + below.pathKey.slice(held.pathKey.length),
      });
    }
    this.entries.set(entry.id, { ...held, ...entry, changeTag: null });
    return Promise.resolve();
  }

  removeSubtree(filesSpaceId: string, id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (entry?.filesSpaceId === filesSpaceId) this.dropSubtree(entry);
    return Promise.resolve();
  }

  search(
    words: readonly string[],
    filesSpaceId: string | undefined,
    limit: number,
  ): Promise<IndexedEntry[]> {
    return Promise.resolve(
      [...this.entries.values()]
        .filter((entry) => filesSpaceId === undefined || entry.filesSpaceId === filesSpaceId)
        .filter((entry) => {
          const own = nameWords(entry.name);
          return words.every((word) => own.some((each) => each.startsWith(word)));
        })
        .toSorted((one, other) => one.name.length - other.name.length)
        .slice(0, limit)
        .map((entry) => this.listed(entry)),
    );
  }

  /** Forgets a Files space's entries, as removing it does. */
  forget(filesSpaceId: string): void {
    for (const entry of this.of(filesSpaceId)) this.entries.delete(entry.id);
  }

  /** The entry at an exact path, for tests. */
  atPath(filesSpaceId: string, path: string): EntryToKeep | undefined {
    return this.of(filesSpaceId).find((entry) => entry.path === path);
  }

  private of(filesSpaceId: string): EntryToKeep[] {
    return [...this.entries.values()].filter((entry) => entry.filesSpaceId === filesSpaceId);
  }

  private childrenOf(filesSpaceId: string, folderId: string): EntryToKeep[] {
    return this.of(filesSpaceId).filter((entry) => entry.parentId === folderId);
  }

  private below(entry: EntryToKeep): EntryToKeep[] {
    return this.of(entry.filesSpaceId).filter((each) =>
      each.pathKey.startsWith(`${entry.pathKey}/`),
    );
  }

  private dropSubtree(entry: EntryToKeep): void {
    for (const below of this.below(entry)) this.entries.delete(below.id);
    this.entries.delete(entry.id);
  }

  private listed(entry: EntryToKeep): IndexedEntry {
    return {
      ...entry,
      itemCount:
        entry.kind === "folder" ? this.childrenOf(entry.filesSpaceId, entry.id).length : null,
    };
  }
}

function byFolderPage(one: FolderPageCursor, other: FolderPageCursor): number {
  if (one.kind !== other.kind) return one.kind === "folder" ? -1 : 1;
  if (one.pathKey === other.pathKey) return 0;
  return one.pathKey < other.pathKey ? -1 : 1;
}

/** The Office settings in memory, the defaults until saved. */
export class FilesSpaceSettingsStoreForTests extends FilesSpaceSettingsStore {
  settings: FilesSpaceSettings = DEFAULT_FILES_SPACE_SETTINGS;

  read(): Promise<FilesSpaceSettings> {
    return Promise.resolve(this.settings);
  }

  save(settings: FilesSpaceSettings): Promise<void> {
    this.settings = settings;
    return Promise.resolve();
  }
}

interface StoredThing {
  readonly kind: "file" | "folder";
  readonly bytes: Uint8Array;
  readonly modifiedAt: Date;
}

interface WriteInParts {
  readonly path: string;
  readonly start: WriteStart;
  readonly parts: Map<number, Uint8Array>;
}

/**
 * A Files space's storage in memory, by the port's rules: paths from the root, folders kept
 * apart from files, a write seen only once it completes. `fail` makes every call fail as given
 * until it is cleared; `notUtf8` marks names a listing answers as not valid UTF-8.
 */
export class FilesSpaceStorageForTests extends FilesSpaceStorage {
  readonly things = new Map<string, StoredThing>([
    ["", { kind: "folder", bytes: new Uint8Array(), modifiedAt: new Date(0) }],
  ]);
  readonly notUtf8 = new Set<string>();
  private readonly writes = new Map<string, WriteInParts>();
  fail: StorageFailure | undefined;
  /** What `spaceLeft` answers: none reported unless a test sets it. */
  spaceLeftAnswer: SpaceLeft = "not-reported";
  /** Every call made, by its operation and path. */
  readonly calls: string[] = [];
  /** How many entries a page of a listing holds. */
  pageSize = 1000;
  private clock = 1_700_000_000_000;

  /** Puts a file at `path`, making its folders. */
  putFile(path: string, content: string | Uint8Array, modifiedAt?: Date): void {
    this.putFolder(parentOf(path));
    this.things.set(path, {
      kind: "file",
      bytes: typeof content === "string" ? new TextEncoder().encode(content) : content,
      modifiedAt: modifiedAt ?? this.tick(),
    });
  }

  /** Puts a folder at `path`, making its parents. */
  putFolder(path: string): void {
    if (path === "" || this.things.has(path)) return;
    this.putFolder(parentOf(path));
    this.things.set(path, { kind: "folder", bytes: new Uint8Array(), modifiedAt: this.tick() });
  }

  /** Deletes a path and everything below it, as a change outside The Office would. */
  drop(path: string): void {
    for (const key of this.things.keys()) {
      if (key === path || key.startsWith(`${path}/`)) this.things.delete(key);
    }
  }

  /** The file's content as text. */
  textAt(path: string): string | undefined {
    const thing = this.things.get(path);
    return thing?.kind === "file" ? new TextDecoder().decode(thing.bytes) : undefined;
  }

  list(path: string, cursor?: string): Promise<StorageListPage> {
    return this.call(`list ${path}`, () => {
      const folder = this.things.get(path);
      if (folder?.kind !== "folder") throw new StorageFailure("not-found", `No folder ${path}.`);
      const children = [...this.things.entries()]
        .filter(([key]) => key !== "" && parentOf(key) === path)
        .map(([key, thing]): StorageListing => {
          const name = key.slice(path === "" ? 0 : path.length + 1);
          return {
            name,
            kind: thing.kind,
            size: thing.kind === "file" ? thing.bytes.length : 0,
            modifiedAt: thing.modifiedAt,
            notUtf8: this.notUtf8.has(key),
          };
        });
      const start = cursor === undefined ? 0 : Number(cursor);
      const end = start + this.pageSize;
      return {
        entries: children.slice(start, end),
        cursor: end < children.length ? String(end) : null,
      };
    });
  }

  stat(path: string): Promise<StorageStat | undefined> {
    return this.call(`stat ${path}`, () => {
      const thing = this.things.get(path);
      if (thing === undefined) return undefined;
      const size = thing.kind === "file" ? thing.bytes.length : 0;
      return {
        kind: thing.kind,
        size,
        modifiedAt: thing.modifiedAt,
        changeTag: thing.kind === "file" ? `${size}-${thing.modifiedAt.getTime()}` : null,
      };
    });
  }

  read(path: string, range?: ByteRange): Promise<Readable> {
    return this.call(`read ${path}`, () => {
      const thing = this.things.get(path);
      if (thing?.kind !== "file") throw new StorageFailure("not-found", `No file ${path}.`);
      const bytes =
        range === undefined ? thing.bytes : thing.bytes.subarray(range.start, range.end + 1);
      return Readable.from([Buffer.from(bytes)]);
    });
  }

  beginWrite(path: string, start: WriteStart): Promise<WriteToken> {
    return this.call(`beginWrite ${path}`, () => {
      const id = randomUUID();
      this.writes.set(id, { path, start, parts: new Map() });
      return { id };
    });
  }

  writePart(token: WriteToken, partNumber: number, part: Readable): Promise<WriteToken> {
    return this.call(`writePart ${partNumber}`, async () => {
      const write = this.writeOf(token);
      const chunks: Buffer[] = [];
      for await (const chunk of part) chunks.push(Buffer.from(chunk as Uint8Array));
      write.parts.set(partNumber, Buffer.concat(chunks));
      return token;
    });
  }

  completeWrite(token: WriteToken, path?: string): Promise<void> {
    return this.call("completeWrite", () => {
      const write = this.writeOf(token);
      const target = path ?? write.path;
      if (write.start.mode === "if-free" && this.things.has(target)) {
        throw new StorageFailure("already-there", `${target} is there already.`);
      }
      if (this.things.get(parentOf(target))?.kind !== "folder") {
        throw new StorageFailure("not-found", `No folder for ${target}.`);
      }
      const parts = [...write.parts.entries()].toSorted(([one], [other]) => one - other);
      this.things.set(target, {
        kind: "file",
        bytes: Buffer.concat(parts.map(([, bytes]) => bytes)),
        modifiedAt: this.tick(),
      });
      this.writes.delete(token["id"] ?? "");
    });
  }

  abortWrite(token: WriteToken): Promise<void> {
    return this.call("abortWrite", () => {
      this.writes.delete(token["id"] ?? "");
    });
  }

  makeFolder(path: string): Promise<void> {
    return this.call(`makeFolder ${path}`, () => {
      if (this.things.has(path)) throw new StorageFailure("already-there", `${path} is there.`);
      if (this.things.get(parentOf(path))?.kind !== "folder") {
        throw new StorageFailure("not-found", `No folder for ${path}.`);
      }
      this.things.set(path, { kind: "folder", bytes: new Uint8Array(), modifiedAt: this.tick() });
    });
  }

  move(from: string, to: string): Promise<void> {
    return this.call(`move ${from}`, () => {
      this.transfer(from, to);
      this.drop(from);
    });
  }

  copy(from: string, to: string): Promise<void> {
    return this.call(`copy ${from}`, () => {
      this.transfer(from, to);
    });
  }

  delete(path: string): Promise<void> {
    return this.call(`delete ${path}`, () => {
      if (!this.things.has(path)) throw new StorageFailure("not-found", `No ${path}.`);
      this.drop(path);
    });
  }

  spaceLeft(): Promise<SpaceLeft> {
    return this.call("spaceLeft", () => this.spaceLeftAnswer);
  }

  /** How many writes are begun and not yet completed or aborted. */
  get unfinishedWrites(): number {
    return this.writes.size;
  }

  private transfer(from: string, to: string): void {
    if (!this.things.has(from)) throw new StorageFailure("not-found", `No ${from}.`);
    if (this.things.has(to)) throw new StorageFailure("already-there", `${to} is there.`);
    for (const [key, thing] of Array.from(this.things.entries())) {
      if (key === from || key.startsWith(`${from}/`)) {
        this.things.set(to + key.slice(from.length), thing);
      }
    }
  }

  private writeOf(token: WriteToken): WriteInParts {
    const write = this.writes.get(token["id"] ?? "");
    if (write === undefined) throw new StorageFailure("not-found", "No such write.");
    return write;
  }

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }

  private async call<Result>(name: string, run: () => Result | Promise<Result>): Promise<Result> {
    this.calls.push(name);
    if (this.fail !== undefined) throw this.fail;
    return run();
  }
}

function parentOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

/**
 * The storage adapters over storages in memory: a local-disk place's storage by its folder (the
 * default `<data>/files/<id>`), every place of another kind refused as not offered yet, and local
 * folders resolved through `links` as symbolic links would.
 */
export class StorageAdaptersForTests extends StorageAdapters {
  readonly storages = new Map<string, FilesSpaceStorageForTests>();
  /** Symbolic links: a folder and the folder it resolves to. */
  readonly links = new Map<string, string>();
  /** The credentials each open was given, newest last. */
  readonly opened: { readonly place: StoragePlace; readonly credentials: StorageCredentials }[] =
    [];
  /** Makes every open fail as given until cleared. */
  openFailure: Error | undefined;

  constructor(readonly officeDataDirectory = "/srv/office-data") {
    super();
  }

  /** The storage of a local folder, made empty the first time it is asked for. */
  storageAt(folder: string): FilesSpaceStorageForTests {
    const held = this.storages.get(folder);
    if (held !== undefined) return held;
    const storage = new FilesSpaceStorageForTests();
    this.storages.set(folder, storage);
    return storage;
  }

  /** The folder a local-disk place is in. */
  folderOf(place: StoragePlace): string {
    return place.rootFolder ?? `${this.officeDataDirectory}/files/${place.filesSpaceId}`;
  }

  locate(place: StoragePlace): Promise<StorageIdentity> {
    if (place.settings.kind !== "local-disk") return Promise.reject(notOffered(place));
    return Promise.resolve({ storage: "local-disk", root: this.resolved(this.folderOf(place)) });
  }

  makeRoot(place: StoragePlace): Promise<void> {
    if (place.settings.kind !== "local-disk") return Promise.reject(notOffered(place));
    this.storageAt(this.folderOf(place));
    return Promise.resolve();
  }

  open(place: StoragePlace, credentials: StorageCredentials): Promise<FilesSpaceStorage> {
    this.opened.push({ place, credentials });
    if (this.openFailure !== undefined) return Promise.reject(this.openFailure);
    if (place.settings.kind !== "local-disk") return Promise.reject(notOffered(place));
    return Promise.resolve(this.storageAt(this.folderOf(place)));
  }

  async withStorageApart<Result>(
    place: StoragePlace,
    credentials: StorageCredentials,
    work: (storage: FilesSpaceStorage) => Promise<Result>,
  ): Promise<Result> {
    return work(await this.open(place, credentials));
  }

  resolveLocalFolder(folder: string): Promise<string> {
    return Promise.resolve(this.resolved(folder));
  }

  /** The Files spaces whose connection was let go of, in order. */
  readonly closed: string[] = [];

  close(filesSpaceId: string): void {
    this.closed.push(filesSpaceId);
  }

  private resolved(folder: string): string {
    for (const [link, target] of this.links) {
      if (folder === link || folder.startsWith(`${link}/`)) {
        return target + folder.slice(link.length);
      }
    }
    return folder;
  }
}

function notOffered(place: StoragePlace): FilesSpaceRefused {
  return new FilesSpaceRefused([`${place.settings.kind} storage isn't offered yet.`]);
}

/** The Projects' folders, as given. */
export class ProjectFoldersForTests extends ProjectFolders {
  constructor(readonly folders: { readonly name: string; readonly path: string }[] = []) {
    super();
  }

  list(): Promise<readonly { readonly name: string; readonly path: string }[]> {
    return Promise.resolve(this.folders);
  }
}

/**
 * Files judged by a simple test: a `.txt` or `.md` name whose bytes hold no NUL is text. Each
 * judgement is counted, for tests of what a refresh judges again.
 */
export class FileKindsForTests extends FileKinds {
  readonly judged: string[] = [];

  judge(name: string, firstBytes: Uint8Array, whole: boolean): FileKind {
    this.judged.push(`${name}${whole ? "" : " (part)"}`);
    const text = /\.(txt|md)$/i.test(name) && !firstBytes.includes(0);
    return { mediaType: text ? "text/plain" : "application/octet-stream", text };
  }
}
