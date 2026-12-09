import { randomUUID } from "node:crypto";
import { constants, type BigIntStats, type Dirent } from "node:fs";
import {
  copyFile,
  link,
  lstat,
  mkdir,
  open,
  opendir,
  realpath,
  rename,
  rm,
  stat,
  statfs,
  unlink,
} from "node:fs/promises";
import type { Readable } from "node:stream";
import { OFFICE_FOLDER, OFFICE_UPLOADS_FOLDER } from "../../domain/office-folder.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import {
  FilesSpaceStorage,
  type ByteRange,
  type OnTransferProgress,
  type SpaceLeft,
  type StorageListing,
  type StorageListPage,
  type StorageStat,
  type WriteMode,
  type WriteStart,
  type WriteToken,
} from "../../ports/files-space-storage.js";
import { errorCode, storageFailureOf } from "./local-disk-failures.js";
import { bytesFromName, nameFromBytes } from "./non-utf8-names.js";

export interface LocalDiskStorageOptions {
  /** The most entries one page of a listing holds; 1,000 by default. */
  readonly pageSize?: number;
}

const DEFAULT_PAGE_SIZE = 1000;
const SLASH = Buffer.from("/");
const OFFICE_FOLDER_BYTES = Buffer.from(OFFICE_FOLDER);
const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const WRITE_MODES: readonly WriteMode[] = ["if-free", "replace"];

/** Errors of a filesystem that keeps no hard links, where putting a file in place renames instead. */
const NO_HARD_LINKS = new Set(["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS"]);

/** A path checked to be under the root: its bytes, and its parent's when it has one. */
interface Located {
  readonly path: string;
  readonly absolute: Buffer;
  readonly parent: Buffer;
}

/** An unfinished write, as its token carries it. */
interface Upload {
  readonly id: string;
  readonly path: string;
  readonly mode: WriteMode;
  readonly size: number;
  readonly partSize: number;
}

/**
 * A local-disk Files space's storage (spec §2.17, "Local disk"), opened on its root folder, an
 * absolute path already resolved through its symbolic links.
 *
 * - **Names** are bytes on the disk; a byte that isn't valid UTF-8 shows as a private-use
 *   character (`non-utf8-names.ts`), and every path the port is given maps back to those bytes.
 * - **Symbolic links** are never followed: one in a folder is left out of its listing and isn't
 *   there for Stat, and a path through one, anywhere along it, fails as not found. Special files
 *   (sockets, fifos, devices) are left out alike. A path with `..`, `.` or an empty name, or an
 *   absolute one, is refused by the storage.
 * - **List** pages through the folder's names sorted by their bytes; the cursor is the hex of the
 *   last name a page held, so a name added or removed between pages never makes another skipped
 *   or shown twice. `.office` is left out of the root's listing, but reachable by path.
 * - **Writes in parts** go to `.office/uploads/<upload id>`, each part at its own offset and
 *   refused unless it holds exactly its size (`partSize`, the last one the rest). Complete
 *   syncs it, checks its size, then puts it in place and syncs the folder: by a rename when
 *   replacing, by a hard link then an unlink when the name must be free, as a link fails at once on
 *   a name taken by another writer. Its file stays when it fails as already there, for a retry or
 *   an abort.
 * - **Move and copy** of a folder to a name that turns up between the check and the rename can
 *   still replace an empty folder there; a file never replaces one. A move rename is reported as
 *   one entry done, at once.
 */
export class LocalDiskStorage extends FilesSpaceStorage {
  private readonly rootBytes: Buffer;
  private readonly pageSize: number;

  constructor(
    readonly root: string,
    options: LocalDiskStorageOptions = {},
  ) {
    super();
    this.rootBytes = Buffer.from(root);
    this.pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  }

  async list(path: string, cursor?: string): Promise<StorageListPage> {
    return failingAsStorage(async () => {
      const folder = await this.existingFolder(path);
      const after = cursor === undefined ? undefined : cursorName(cursor);
      const leaveOut = path === "" ? OFFICE_FOLDER_BYTES : undefined;
      const names: Buffer[] = [];
      for await (const entry of entriesOf(folder)) {
        if (entry.isSymbolicLink() || isSpecial(entry)) continue;
        if (leaveOut?.equals(entry.name)) continue;
        if (after && Buffer.compare(entry.name, after) <= 0) continue;
        names.push(entry.name);
      }
      names.sort(Buffer.compare);
      const page = names.slice(0, this.pageSize);
      const entries: StorageListing[] = [];
      for (const name of page) {
        const stats = await lstatIfThere(Buffer.concat([folder, SLASH, name]));
        if (!stats || (!stats.isFile() && !stats.isDirectory())) continue;
        entries.push({ ...nameFromBytes(name), ...entryOf(stats) });
      }
      const last = page.at(-1);
      return {
        entries,
        cursor: names.length > page.length && last ? last.toString("hex") : null,
      };
    });
  }

  async stat(path: string): Promise<StorageStat | undefined> {
    return failingAsStorage(async () => {
      const located = await this.locatedIfThere(path);
      if (!located) return undefined;
      const stats = await lstatIfThere(located.absolute);
      if (!stats || (!stats.isFile() && !stats.isDirectory())) return undefined;
      return {
        ...entryOf(stats),
        changeTag: stats.isFile() ? `${stats.size}-${stats.mtimeNs}` : null,
      };
    });
  }

  async read(path: string, range?: ByteRange): Promise<Readable> {
    return failingAsStorage(async () => {
      if (range && (range.start < 0 || range.end < range.start)) {
        throw new StorageFailure(
          "refused-by-the-storage",
          `${range.start}-${range.end} isn't a byte range.`,
        );
      }
      const located = await this.located(path);
      if ((await this.entryThere(located)).isDirectory()) {
        throw new StorageFailure("refused-by-the-storage", `${path} is a folder, not a file.`);
      }
      // O_NOFOLLOW and O_NONBLOCK, as it may have become a link or a fifo since its lstat.
      const handle = await open(
        located.absolute,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      ).catch((error: unknown) => {
        throw errorCode(error) === "ELOOP" ? notThere(path) : error;
      });
      try {
        if (!(await handle.stat()).isFile()) throw notThere(path);
      } catch (error) {
        await handle.close();
        throw error;
      }
      return handle.createReadStream(range ? { start: range.start, end: range.end } : {});
    });
  }

  async beginWrite(path: string, start: WriteStart): Promise<WriteToken> {
    return failingAsStorage(async () => {
      if (!WRITE_MODES.includes(start.mode)) {
        throw new StorageFailure("refused-by-the-storage", `${start.mode} isn't a write mode.`);
      }
      if (!isCount(start.size) || !isCount(start.partSize) || start.partSize === 0) {
        throw new StorageFailure(
          "refused-by-the-storage",
          `A write of ${start.size} bytes in parts of ${start.partSize} can't be written.`,
        );
      }
      await this.located(path);
      const id = randomUUID();
      const handle = await open(await this.uploadFile(id, true), "wx");
      await handle.close();
      return {
        upload: id,
        path,
        mode: start.mode,
        size: String(start.size),
        partSize: String(start.partSize),
      };
    });
  }

  async writePart(token: WriteToken, partNumber: number, part: Readable): Promise<WriteToken> {
    return failingAsStorage(async () => {
      const upload = uploadOf(token);
      if (!Number.isInteger(partNumber) || partNumber < 1) {
        throw new StorageFailure("refused-by-the-storage", `${partNumber} isn't a part's number.`);
      }
      const offset = (partNumber - 1) * upload.partSize;
      const most = Math.min(upload.partSize, upload.size - offset);
      if (most < 0) {
        throw new StorageFailure(
          "refused-by-the-storage",
          `Part ${partNumber} starts past the write's ${upload.size} bytes.`,
        );
      }
      const handle = await open(await this.uploadFile(upload.id, false), "r+");
      try {
        let written = 0;
        for await (const chunk of part) {
          const bytes: Buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
          if (written + bytes.length > most) {
            throw new StorageFailure(
              "refused-by-the-storage",
              `Part ${partNumber} holds more than its ${most} bytes.`,
            );
          }
          await handle.write(bytes, 0, bytes.length, offset + written);
          written += bytes.length;
        }
        // A part cut short would leave a hole that a later part past it hides from the size check.
        if (written < most) {
          throw new StorageFailure(
            "refused-by-the-storage",
            `Part ${partNumber} holds ${written} bytes, not its ${most}; send it again.`,
          );
        }
      } finally {
        await handle.close();
      }
      return token;
    });
  }

  async completeWrite(token: WriteToken, path?: string): Promise<void> {
    return failingAsStorage(async () => {
      const upload = uploadOf(token);
      const file = await this.uploadFile(upload.id, false);
      const handle = await open(file, "r+");
      try {
        await handle.sync();
        const { size } = await handle.stat();
        if (size !== upload.size) {
          throw new StorageFailure(
            "refused-by-the-storage",
            `The write holds ${size} bytes, not the ${upload.size} it began with.`,
          );
        }
      } finally {
        await handle.close();
      }
      const target = await this.located(path ?? upload.path);
      await putFileInPlace(
        file,
        target.absolute,
        upload.mode,
        await sameDevice(file, target.parent),
      );
      await syncFolder(target.parent);
    });
  }

  async abortWrite(token: WriteToken): Promise<void> {
    return failingAsStorage(async () => {
      const upload = uploadOf(token);
      await rm(await this.uploadFile(upload.id, false), { force: true });
    });
  }

  async makeFolder(path: string): Promise<void> {
    return failingAsStorage(async () => {
      await mkdir((await this.located(path)).absolute);
    });
  }

  async move(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return failingAsStorage(async () => {
      const source = await this.located(from);
      const sourceStats = await this.entryThere(source);
      const target = await this.located(to);
      if (await sameDevice(source.parent, target.parent)) {
        try {
          if (sourceStats.isFile()) {
            await linkInPlace(source.absolute, target.absolute);
            await unlink(source.absolute);
          } else {
            await refuseTaken(target.absolute, to);
            await rename(source.absolute, target.absolute);
          }
          await syncFolder(target.parent);
          const size = Number(sourceStats.size);
          onProgress?.({ files: { done: 1, total: 1 }, bytes: { done: size, total: size } });
          return;
        } catch (error) {
          if (errorCode(error) !== "EXDEV") throw error;
        }
      }
      // Across two filesystems under the root: a copy, a check of its size, then the delete.
      await this.copyAcross(source, sourceStats, target, onProgress);
      await rm(source.absolute, { recursive: true });
    });
  }

  async copy(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return failingAsStorage(async () => {
      const source = await this.located(from);
      const sourceStats = await this.entryThere(source);
      const target = await this.located(to);
      await refuseTaken(target.absolute, to);
      const uploads = await this.uploadsFolder();
      if (!(await sameDevice(uploads, target.parent))) {
        await this.copyAcross(source, sourceStats, target, onProgress);
        return;
      }
      // Copied into `.office/uploads/` first, so nothing shows at `to` until it is whole.
      const temporary = Buffer.concat([uploads, SLASH, Buffer.from(randomUUID())]);
      const tally = await tallyOf(source.absolute, sourceStats, onProgress);
      try {
        if (sourceStats.isFile()) {
          await copyFile(source.absolute, temporary, constants.COPYFILE_FICLONE);
          tally.fileDone(Number(sourceStats.size));
          await linkInPlace(temporary, target.absolute);
          await unlink(temporary);
        } else {
          await mkdir(temporary);
          await copyInto(source.absolute, temporary, tally);
          await refuseTaken(target.absolute, to);
          await rename(temporary, target.absolute);
        }
      } catch (error) {
        await rm(temporary, { recursive: true, force: true });
        throw error;
      }
      await syncFolder(target.parent);
      tally.finish();
    });
  }

  async delete(path: string): Promise<void> {
    return failingAsStorage(async () => {
      const located = await this.located(path);
      await this.entryThere(located);
      await rm(located.absolute, { recursive: true });
    });
  }

  async spaceLeft(): Promise<SpaceLeft> {
    return failingAsStorage(async () => {
      const stats = await statfs(this.rootBytes, { bigint: true });
      return Number(stats.bavail * stats.bsize);
    });
  }

  /**
   * A copy written straight to its place, as `.office/uploads/` is on another filesystem, then
   * checked by its size.
   */
  private async copyAcross(
    source: Located,
    sourceStats: BigIntStats,
    target: Located,
    onProgress: OnTransferProgress | undefined,
  ): Promise<void> {
    const tally = await tallyOf(source.absolute, sourceStats, onProgress);
    // Made exclusively first, so a name another writer took is never removed below.
    if (sourceStats.isFile()) await (await open(target.absolute, "wx")).close();
    else await mkdir(target.absolute);
    try {
      if (sourceStats.isFile()) {
        await copyFile(source.absolute, target.absolute, constants.COPYFILE_FICLONE);
        tally.fileDone(Number(sourceStats.size));
      } else {
        await copyInto(source.absolute, target.absolute, tally);
      }
      const copied = await tallyOf(target.absolute, await lstat(target.absolute, { bigint: true }));
      if (copied.total.bytes !== tally.total.bytes) {
        throw new StorageFailure(
          "refused-by-the-storage",
          `The copy of ${source.path} holds ${copied.total.bytes} bytes, not ${tally.total.bytes}.`,
        );
      }
    } catch (error) {
      await rm(target.absolute, { recursive: true, force: true });
      throw error;
    }
    await syncFolder(target.parent);
    tally.finish();
  }

  /** A path's bytes under the root, its parent checked to be a folder under the root. */
  private async located(path: string): Promise<Located> {
    const names = namesOf(path);
    if (names.length === 0) {
      throw new StorageFailure(
        "refused-by-the-storage",
        "The root folder itself can't be changed.",
      );
    }
    const parent = this.absoluteOf(names.slice(0, -1));
    await this.insideRoot(parent, path);
    return { path, absolute: Buffer.concat([parent, SLASH, names.at(-1) as Buffer]), parent };
  }

  /** As `located`, but undefined where a path's parent isn't there or is reached by a link. */
  private async locatedIfThere(path: string): Promise<Located | { absolute: Buffer } | undefined> {
    if (namesOf(path).length === 0) return { absolute: this.rootBytes };
    try {
      return await this.located(path);
    } catch (error) {
      const code = errorCode(error);
      if (code === "ENOENT" || code === "ENOTDIR") return undefined;
      if (error instanceof StorageFailure && error.kind === "not-found") return undefined;
      throw error;
    }
  }

  /** A folder's bytes, the folder itself under the root and reached by no link. */
  private async existingFolder(path: string): Promise<Buffer> {
    const absolute = this.absoluteOf(namesOf(path));
    await this.insideRoot(absolute, path);
    return absolute;
  }

  /** A file or folder's own stats, a link or special file failing as not there. */
  private async entryThere(located: Located): Promise<BigIntStats> {
    const stats = await lstat(located.absolute, { bigint: true });
    if (!stats.isFile() && !stats.isDirectory()) throw notThere(located.path);
    return stats;
  }

  /**
   * Fails as not found unless `absolute` is itself, resolved through its links: so no link along
   * it, which could reach outside the root.
   */
  private async insideRoot(absolute: Buffer, path: string): Promise<void> {
    const resolved = await realpath(absolute, { encoding: "buffer" });
    if (!resolved.equals(absolute)) throw notThere(path);
  }

  private absoluteOf(names: readonly Buffer[]): Buffer {
    return Buffer.concat([this.rootBytes, ...names.flatMap((name) => [SLASH, name])]);
  }

  /** `.office/uploads/`, made where it isn't yet; never reached by a link. */
  private async uploadsFolder(): Promise<Buffer> {
    const folder = this.absoluteOf(
      OFFICE_UPLOADS_FOLDER.split("/").map((name) => Buffer.from(name)),
    );
    await mkdir(folder, { recursive: true });
    await this.insideRoot(folder, OFFICE_UPLOADS_FOLDER);
    return folder;
  }

  private async uploadFile(id: string, makeFolder: boolean): Promise<Buffer> {
    const folder = makeFolder
      ? await this.uploadsFolder()
      : this.absoluteOf(OFFICE_UPLOADS_FOLDER.split("/").map((name) => Buffer.from(name)));
    return Buffer.concat([folder, SLASH, Buffer.from(id)]);
  }
}

/** A port path's names as the disk's bytes; `..`, `.`, an empty name or a leading `/` refused. */
function namesOf(path: string): Buffer[] {
  if (path === "") return [];
  const names = path.split("/");
  if (names.some((name) => name === "" || name === "." || name === "..")) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `${path} isn't a path from the Files space's root: it starts with "/", or holds "..", "." or an empty name.`,
    );
  }
  return names.map(bytesFromName);
}

function notThere(path: string): StorageFailure {
  return new StorageFailure(
    "not-found",
    `${path} isn't there: a symbolic link or special file, or a path through one, is never followed.`,
  );
}

async function failingAsStorage<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw storageFailureOf(error);
  }
}

function cursorName(cursor: string): Buffer {
  if (!/^(?:[0-9a-f]{2})+$/u.test(cursor)) {
    throw new StorageFailure("refused-by-the-storage", `${cursor} isn't a listing's cursor.`);
  }
  return Buffer.from(cursor, "hex");
}

function uploadOf(token: WriteToken): Upload {
  const { upload: id, path, mode, size, partSize } = token;
  const sizeNumber = Number(size);
  const partSizeNumber = Number(partSize);
  if (
    id === undefined ||
    !UPLOAD_ID.test(id) ||
    path === undefined ||
    !WRITE_MODES.includes(mode as WriteMode) ||
    !isCount(sizeNumber) ||
    !isCount(partSizeNumber) ||
    partSizeNumber === 0
  ) {
    throw new StorageFailure("refused-by-the-storage", "The write's token isn't a local disk's.");
  }
  return { id, path, mode: mode as WriteMode, size: sizeNumber, partSize: partSizeNumber };
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

async function* entriesOf(folder: Buffer): AsyncGenerator<Dirent<Buffer>> {
  // Node reads names as bytes with this encoding, which its types leave out.
  const entries = await opendir(folder, { encoding: "buffer" as BufferEncoding });
  for await (const entry of entries) yield entry as unknown as Dirent<Buffer>;
}

function isSpecial(entry: Dirent<Buffer>): boolean {
  return entry.isSocket() || entry.isFIFO() || entry.isBlockDevice() || entry.isCharacterDevice();
}

async function lstatIfThere(absolute: Buffer): Promise<BigIntStats | undefined> {
  try {
    return await lstat(absolute, { bigint: true });
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

function entryOf(stats: BigIntStats): Omit<StorageStat, "changeTag"> {
  return {
    kind: stats.isDirectory() ? "folder" : "file",
    size: stats.isDirectory() ? 0 : Number(stats.size),
    modifiedAt: new Date(Number(stats.mtimeNs / 1_000_000n)),
  };
}

async function sameDevice(one: Buffer, other: Buffer): Promise<boolean> {
  const [first, second] = await Promise.all([stat(one), stat(other)]);
  return first.dev === second.dev;
}

async function refuseTaken(absolute: Buffer, path: string): Promise<void> {
  if (await lstatIfThere(absolute)) {
    throw new StorageFailure("already-there", `${path} is there already.`);
  }
}

/** Gives `source` the name `target` only while it is free, atomically where hard links are kept. */
async function linkInPlace(source: Buffer, target: Buffer): Promise<void> {
  try {
    await link(source, target);
  } catch (error) {
    if (!NO_HARD_LINKS.has(errorCode(error) ?? "")) throw error;
    if (await lstatIfThere(target)) throw error;
    await rename(source, target);
    return;
  }
}

async function putFileInPlace(
  file: Buffer,
  target: Buffer,
  mode: WriteMode,
  onOneFilesystem: boolean,
): Promise<void> {
  if (!onOneFilesystem) {
    const exclusive = mode === "if-free" ? constants.COPYFILE_EXCL : 0;
    await copyFile(file, target, exclusive | constants.COPYFILE_FICLONE);
    await unlink(file);
  } else if (mode === "replace") {
    await rename(file, target);
  } else {
    await linkInPlace(file, target);
    await rm(file, { force: true });
  }
}

/** Syncs a folder, so the names just put in it outlast a crash. */
async function syncFolder(folder: Buffer): Promise<void> {
  const handle = await open(folder, constants.O_RDONLY | constants.O_DIRECTORY);
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** How far a copy has gone, its totals counted first, reported as each file is done. */
class Tally {
  private readonly done = { files: 0, bytes: 0 };

  constructor(
    readonly total: { readonly files: number; readonly bytes: number },
    private readonly onProgress: OnTransferProgress | undefined,
  ) {}

  fileDone(bytes: number): void {
    this.done.files += 1;
    this.done.bytes += bytes;
    this.report();
  }

  /** Reports the copy whole, also when it held no file. */
  finish(): void {
    this.done.files = this.total.files;
    this.done.bytes = this.total.bytes;
    this.report();
  }

  private report(): void {
    this.onProgress?.({
      files: { done: this.done.files, total: this.total.files },
      bytes: { done: this.done.bytes, total: this.total.bytes },
    });
  }
}

/** A file's or folder's totals, its links and special files left out. */
async function tallyOf(
  absolute: Buffer,
  stats: BigIntStats,
  onProgress?: OnTransferProgress,
): Promise<Tally> {
  const total = { files: 0, bytes: 0 };
  const count = async (folder: Buffer): Promise<void> => {
    for await (const entry of entriesOf(folder)) {
      const child = Buffer.concat([folder, SLASH, entry.name]);
      const childStats = await lstatIfThere(child);
      if (childStats?.isDirectory()) {
        await count(child);
      } else if (childStats?.isFile()) {
        total.files += 1;
        total.bytes += Number(childStats.size);
      }
    }
  };
  if (stats.isFile()) {
    total.files = 1;
    total.bytes = Number(stats.size);
  } else {
    await count(absolute);
  }
  return new Tally(total, onProgress);
}

/** Copies a folder's files and folders into `target`, its links and special files left out. */
async function copyInto(source: Buffer, target: Buffer, tally: Tally): Promise<void> {
  for await (const entry of entriesOf(source)) {
    const from = Buffer.concat([source, SLASH, entry.name]);
    const to = Buffer.concat([target, SLASH, entry.name]);
    const stats = await lstatIfThere(from);
    if (stats?.isDirectory()) {
      await mkdir(to);
      await copyInto(from, to, tally);
    } else if (stats?.isFile()) {
      await copyFile(from, to, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
      tally.fileDone(Number(stats.size));
    }
  }
}
