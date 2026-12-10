import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { Client, Dirent, StorageHandle } from "@clinth/smb3-client";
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
import { TransferTally } from "../transfer-tally.js";
import { missingRootFailureOf, type SmbRoot } from "./smb-failures.js";
import { SmbSession, type SmbAddress } from "./smb-session.js";

export interface SmbStorageOptions extends SmbAddress {
  /** The share's name, as `\\server\share` names it. */
  readonly share: string;
  /** The Files space's root folder in the share, `/`-separated; empty for the share's root. */
  readonly rootPath: string;
  /** The most entries one page of a listing holds; 1,000 by default. */
  readonly pageSize?: number;
}

const DEFAULT_PAGE_SIZE = 1000;
/** The most bytes one read or write asks for; the library splits it by the server's limits. */
const CHUNK = 1024 * 1024;
const FILE_ATTRIBUTE_REPARSE_POINT = 0x400;
const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const WRITE_MODES: readonly WriteMode[] = ["if-free", "replace"];
const UPLOADS_NAMES = OFFICE_UPLOADS_FOLDER.split("/");

/** An unfinished write, as its token carries it. */
interface Upload {
  readonly id: string;
  readonly path: string;
  readonly mode: WriteMode;
  readonly size: number;
  readonly partSize: number;
}

/**
 * An SMB Files space's storage (spec §2.17, "SMB"), opened on a folder of one share, on one
 * session kept open (`smb-session.ts`).
 *
 * - **Names** are the share's, UTF-16 on the wire; a path with `..`, `.`, an empty name or `\`, or
 *   an absolute one, is refused by the storage before anything is sent. Reparse points (links,
 *   junctions) are left out of listings and aren't there for Stat.
 * - **List** reads the whole folder, then pages through its names sorted by their UTF-8 bytes; the
 *   cursor is the hex of the last name a page held. `.office` is left out of the root's listing.
 * - **Writes in parts** go to `.office/uploads/<upload id>` on the share, each part written at its
 *   own offset and refused unless it holds exactly its size. Complete checks the size, then renames
 *   the file into place, replacing only for a replacing write: a name taken answers already there,
 *   and the file stays for a retry or an abort.
 * - **Copy** reads and writes every file back through the service into `.office/uploads/`, then
 *   renames it into place, so nothing shows at the target until it is whole.
 * - **Space left** isn't reported: the library has no file-system size query.
 */
export class SmbStorage extends FilesSpaceStorage {
  private readonly session: SmbSession;
  private readonly share: string;
  private readonly rootNames: readonly string[];
  private readonly root: SmbRoot;
  private readonly pageSize: number;

  constructor(options: SmbStorageOptions) {
    super();
    this.session = new SmbSession(options);
    this.share = shareOf(options.share);
    this.rootNames = rootNamesOf(options.rootPath);
    this.root = { server: options.server.trim(), share: this.share, rootNames: this.rootNames };
    this.pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  }

  async list(path: string, cursor?: string): Promise<StorageListPage> {
    const folder = this.sharePath(namesOf(path));
    const after = cursor === undefined ? undefined : cursorName(cursor);
    const leaveOut = path === "" ? OFFICE_FOLDER : undefined;
    const found = await this.session.run((client) =>
      this.onRoot(path, client.readdir(folder, { withFileTypes: true })),
    );
    const listed = found
      .filter((entry) => isFileOrFolder(entry) && entry.name !== leaveOut)
      .map((entry) => ({ entry, bytes: Buffer.from(entry.name) }))
      .filter(({ bytes }) => after === undefined || Buffer.compare(bytes, after) > 0)
      .toSorted((one, other) => Buffer.compare(one.bytes, other.bytes));
    const page = listed.slice(0, this.pageSize);
    const last = page.at(-1);
    return {
      entries: page.map(({ entry }) => listingOf(entry)),
      cursor: listed.length > page.length && last ? last.bytes.toString("hex") : null,
    };
  }

  async stat(path: string): Promise<StorageStat | undefined> {
    const target = this.sharePath(namesOf(path));
    try {
      const stats = await this.session.run((client) => this.onRoot(path, client.stat(target)));
      if ((stats.attributes & FILE_ATTRIBUTE_REPARSE_POINT) !== 0) return undefined;
      return {
        kind: stats.isDirectory ? "folder" : "file",
        size: stats.isDirectory ? 0 : stats.size,
        modifiedAt: dateOrNull(stats.mtime),
        changeTag: stats.isDirectory ? null : `${stats.size}-${stats.mtime.getTime()}`,
      };
    } catch (error) {
      // The root itself not there fails in plain words, as the connection check shows them.
      if (path !== "" && error instanceof StorageFailure && error.kind === "not-found") {
        return undefined;
      }
      throw error;
    }
  }

  async read(path: string, range?: ByteRange): Promise<Readable> {
    if (range && (range.start < 0 || range.end < range.start)) {
      throw new StorageFailure(
        "refused-by-the-storage",
        `${range.start}-${range.end} isn't a byte range.`,
      );
    }
    const file = this.sharePath(namesOf(path));
    return this.session.run(async (client) => {
      const handle = await client.openStorage(file, { directory: false });
      return this.streamOf(client, handle, range?.start ?? 0, range?.end);
    });
  }

  async beginWrite(path: string, start: WriteStart): Promise<WriteToken> {
    if (!WRITE_MODES.includes(start.mode)) {
      throw new StorageFailure("refused-by-the-storage", `${start.mode} isn't a write mode.`);
    }
    if (!isCount(start.size) || !isCount(start.partSize) || start.partSize === 0) {
      throw new StorageFailure(
        "refused-by-the-storage",
        `A write of ${start.size} bytes in parts of ${start.partSize} can't be written.`,
      );
    }
    const names = changeableNamesOf(path);
    const id = randomUUID();
    await this.session.run(async (client) => {
      await this.requireFolder(client, names.slice(0, -1), path);
      await this.makeUploadsFolder(client);
      const handle = await client.openStorage(this.uploadPath(id), {
        write: true,
        read: false,
        exclusive: true,
        directory: false,
      });
      await handle.close();
    });
    return {
      upload: id,
      path,
      mode: start.mode,
      size: String(start.size),
      partSize: String(start.partSize),
    };
  }

  async writePart(token: WriteToken, partNumber: number, part: Readable): Promise<WriteToken> {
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
    await this.session.run(async (client) => {
      const handle = await client.openStorage(this.uploadPath(upload.id), {
        write: true,
        read: false,
        directory: false,
      });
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
          await handle.write(offset + written, bytes);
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
        await closeQuietly(handle);
      }
    });
    return token;
  }

  async completeWrite(token: WriteToken, path?: string): Promise<void> {
    const upload = uploadOf(token);
    const target = changeableNamesOf(path ?? upload.path);
    const file = this.uploadPath(upload.id);
    await this.session.run(async (client) => {
      const { size } = await client.stat(file);
      if (size !== upload.size) {
        throw new StorageFailure(
          "refused-by-the-storage",
          `The write holds ${size} bytes, not the ${upload.size} it began with.`,
        );
      }
      const handle = await client.openStorage(file, {
        read: false,
        deleteAccess: true,
        directory: false,
      });
      try {
        // Renamed in place on the server: never replacing for an if-free write, so a name another
        // writer took answers already there, and the upload stays.
        await handle.rename(this.inSharePath(target), upload.mode === "replace");
      } finally {
        await closeQuietly(handle);
      }
    });
  }

  async abortWrite(token: WriteToken): Promise<void> {
    const upload = uploadOf(token);
    try {
      await this.session.run((client) => client.rm(this.uploadPath(upload.id)));
    } catch (error) {
      if (error instanceof StorageFailure && error.kind === "not-found") return;
      throw error;
    }
  }

  async makeFolder(path: string): Promise<void> {
    const folder = this.sharePath(changeableNamesOf(path));
    await this.session.run((client) => client.mkdir(folder));
  }

  async move(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    const source = this.sharePath(changeableNamesOf(from));
    const target = this.sharePath(changeableNamesOf(to));
    await this.session.run(async (client) => {
      const stats = await client.stat(source);
      // An SMB rename never replaces what is at the target.
      await client.rename(source, target);
      const size = stats.isDirectory ? 0 : stats.size;
      onProgress?.({ files: { done: 1, total: 1 }, bytes: { done: size, total: size } });
    });
  }

  async copy(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    const sourceNames = changeableNamesOf(from);
    const targetNames = changeableNamesOf(to);
    await this.session.run(async (client) => {
      const source = this.sharePath(sourceNames);
      const stats = await client.stat(source);
      await this.refuseTaken(client, targetNames, to);
      await this.requireFolder(client, targetNames.slice(0, -1), to);
      const tally = await this.tallyOf(client, source, stats.isDirectory, stats.size, onProgress);
      await this.makeUploadsFolder(client);
      // Copied into `.office/uploads/` first, so nothing shows at `to` until it is whole.
      const temporary = this.uploadPath(randomUUID());
      try {
        if (stats.isDirectory) {
          await client.mkdir(temporary);
          await this.copyInto(client, source, temporary, tally);
        } else {
          await this.copyFile(client, source, temporary);
          tally.fileDone(stats.size);
        }
        await client.rename(temporary, this.sharePath(targetNames));
      } catch (error) {
        const removing = stats.isDirectory
          ? this.removeTree(client, temporary)
          : client.rm(temporary);
        await removing.catch(() => undefined);
        throw error;
      }
      tally.finish();
    });
  }

  async delete(path: string): Promise<void> {
    const target = this.sharePath(changeableNamesOf(path));
    await this.session.run(async (client) => {
      const stats = await client.stat(target);
      if (stats.isDirectory) await this.removeTree(client, target);
      else await client.rm(target);
    });
  }

  spaceLeft(): Promise<SpaceLeft> {
    return Promise.resolve("not-reported");
  }

  /** Closes the session; a later call opens a new one. */
  destroy(): void {
    this.session.close();
  }

  /**
   * A call on `path`, failing in plain words when it is the root itself and its share or folder
   * isn't there (spec §2.17, "Connection check"); calls below the root fail as the server says.
   */
  private async onRoot<T>(path: string, call: Promise<T>): Promise<T> {
    try {
      return await call;
    } catch (error) {
      throw (path === "" && missingRootFailureOf(error, this.root)) || error;
    }
  }

  /** A path as the library takes it: the share, the root, then the names. */
  private sharePath(names: readonly string[]): string {
    return [this.share, ...this.rootNames, ...names].join("/");
  }

  /** A path from the share's root, as a rename's target names it. */
  private inSharePath(names: readonly string[]): string {
    return [...this.rootNames, ...names].join("/");
  }

  private uploadPath(id: string): string {
    return this.sharePath([...UPLOADS_NAMES, id]);
  }

  /** Fails as not found unless the folder holding a new name is there and is a folder. */
  private async requireFolder(client: Client, names: readonly string[], path: string) {
    if (names.length === 0) return;
    const stats = await client.stat(this.sharePath(names));
    if (!stats.isDirectory) {
      throw new StorageFailure(
        "not-found",
        `${path} isn't in a folder: ${names.join("/")} is a file.`,
      );
    }
  }

  private async refuseTaken(client: Client, names: readonly string[], path: string) {
    try {
      await client.stat(this.sharePath(names));
    } catch (error) {
      if (this.session.failed(error, client).kind === "not-found") return;
      throw error;
    }
    throw new StorageFailure("already-there", `${path} is there already.`);
  }

  /** `.office/uploads/`, made where it isn't yet. */
  private async makeUploadsFolder(client: Client): Promise<void> {
    for (let depth = 1; depth <= UPLOADS_NAMES.length; depth += 1) {
      try {
        await client.mkdir(this.sharePath(UPLOADS_NAMES.slice(0, depth)));
      } catch (error) {
        if (this.session.failed(error, client).kind !== "already-there") throw error;
      }
    }
  }

  /** A file read from the handle, from `start` to `end` included or to its end; closed after. */
  private streamOf(client: Client, handle: StorageHandle, start: number, end?: number): Readable {
    const session = this.session;
    let position = start;
    const next = async (): Promise<Buffer | null> => {
      const length = Math.min(CHUNK, end === undefined ? CHUNK : end + 1 - position);
      if (length <= 0) return null;
      const bytes = await handle.read(position, length);
      position += bytes.length;
      return bytes.length === 0 ? null : bytes;
    };
    const stream = new Readable({
      read() {
        next().then(
          (bytes) => this.push(bytes),
          (error: unknown) => this.destroy(session.failed(error, client)),
        );
      },
    });
    // "close" comes however the stream ends: read to its end, failed or destroyed by its reader.
    stream.once("close", () => void handle.close().catch(() => undefined));
    return stream;
  }

  private async copyFile(client: Client, source: string, target: string): Promise<void> {
    const from = await client.openStorage(source, { directory: false });
    try {
      const to = await client.openStorage(target, {
        write: true,
        read: false,
        exclusive: true,
        directory: false,
      });
      try {
        for (let position = 0; ;) {
          const bytes = await from.read(position, CHUNK);
          if (bytes.length === 0) break;
          await to.write(position, bytes);
          position += bytes.length;
        }
      } finally {
        await closeQuietly(to);
      }
    } finally {
      await closeQuietly(from);
    }
  }

  /** Copies a folder's files and folders into `target`, its reparse points left out. */
  private async copyInto(client: Client, source: string, target: string, tally: TransferTally) {
    for (const entry of await client.readdir(source, { withFileTypes: true })) {
      if (!isFileOrFolder(entry)) continue;
      const from = `${source}/${entry.name}`;
      const to = `${target}/${entry.name}`;
      if (entry.isDirectory()) {
        await client.mkdir(to);
        await this.copyInto(client, from, to, tally);
      } else {
        await this.copyFile(client, from, to);
        tally.fileDone(entry.size);
      }
    }
  }

  /**
   * A folder removed whole, each file then each folder, deepest first. Every delete is reported
   * by the server as it happens, so a folder left behind fails rather than passing unseen.
   */
  private async removeTree(client: Client, folder: string): Promise<void> {
    for (const entry of await client.readdir(folder, { withFileTypes: true })) {
      const child = `${folder}/${entry.name}`;
      if (entry.isDirectory() && !isReparsePoint(entry)) await this.removeTree(client, child);
      else await client.rm(child);
    }
    await client.rmdir(folder);
  }

  private async tallyOf(
    client: Client,
    path: string,
    isFolder: boolean,
    size: number,
    onProgress: OnTransferProgress | undefined,
  ): Promise<TransferTally> {
    const total = { files: 0, bytes: 0 };
    const count = async (folder: string): Promise<void> => {
      for (const entry of await client.readdir(folder, { withFileTypes: true })) {
        if (!isFileOrFolder(entry)) continue;
        if (entry.isDirectory()) {
          await count(`${folder}/${entry.name}`);
        } else {
          total.files += 1;
          total.bytes += entry.size;
        }
      }
    };
    if (isFolder) {
      await count(path);
    } else {
      total.files = 1;
      total.bytes = size;
    }
    return new TransferTally(total, onProgress);
  }
}

/** A port path's names; `..`, `.`, an empty name, `\` or a leading `/` refused. */
function namesOf(path: string): string[] {
  if (path === "") return [];
  const names = path.split("/");
  if (names.some((name) => name === "" || name === "." || name === ".." || name.includes("\\"))) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `${path} isn't a path from the Files space's root: it starts with "/", or holds "..", ".", "\\" or an empty name.`,
    );
  }
  return names;
}

/** As `namesOf`, refusing the root itself, which can't be written, moved or deleted. */
function changeableNamesOf(path: string): string[] {
  const names = namesOf(path);
  if (names.length === 0) {
    throw new StorageFailure("refused-by-the-storage", "The root folder itself can't be changed.");
  }
  return names;
}

function shareOf(share: string): string {
  const trimmed = share.trim();
  if (trimmed === "" || /[/\\]/u.test(trimmed)) {
    throw new StorageFailure("refused-by-the-storage", `"${share}" isn't an SMB share's name.`);
  }
  return trimmed;
}

function rootNamesOf(rootPath: string): string[] {
  const names = rootPath.split(/[/\\]/u).filter((name) => name !== "");
  if (names.some((name) => name === "." || name === "..")) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `"${rootPath}" isn't a folder in the share: it holds "." or "..".`,
    );
  }
  return names;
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
    throw new StorageFailure("refused-by-the-storage", "The write's token isn't an SMB share's.");
  }
  return { id, path, mode: mode as WriteMode, size: sizeNumber, partSize: partSizeNumber };
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isReparsePoint(entry: Dirent): boolean {
  return (entry.attributes & FILE_ATTRIBUTE_REPARSE_POINT) !== 0;
}

function isFileOrFolder(entry: Dirent): boolean {
  return !isReparsePoint(entry) && (entry.isFile() || entry.isDirectory());
}

function listingOf(entry: Dirent): StorageListing {
  const isFolder = entry.isDirectory();
  return {
    name: entry.name,
    kind: isFolder ? "folder" : "file",
    size: isFolder ? 0 : entry.size,
    modifiedAt: dateOrNull(entry.mtime),
    notUtf8: false,
  };
}

/** A server that keeps no time answers the zero time. */
function dateOrNull(date: Date): Date | null {
  return date.getTime() === 0 ? null : date;
}

/** Closes a handle, which a dropped connection has closed already. */
async function closeQuietly(handle: StorageHandle): Promise<void> {
  await handle.close().catch(() => undefined);
}
