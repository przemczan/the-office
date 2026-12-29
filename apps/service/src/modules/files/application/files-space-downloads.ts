import { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import yazl from "yazl";
import { resolveRange, type RangeAsked } from "../../../platform/files/byte-ranges.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { isInOfficeFolder } from "../domain/office-folder.js";
import { FileKinds } from "../ports/file-kinds.js";
import type { IndexedEntry } from "../ports/files-space-index-repository.js";
import type { ByteRange, FilesSpaceStorage } from "../ports/files-space-storage.js";
import { judgeFile, listWhole } from "./files-space-index.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { FilesSpaceWrites } from "./files-space-writes.js";

/**
 * A file as it is sent: the whole of it or one range, as a stream, with its name and its judged
 * kind, which type it.
 */
export interface FileContent {
  readonly name: string;
  /** Null when it was never judged. */
  readonly mediaType: string | null;
  readonly text: boolean;
  /** The file's size in the storage now, in bytes. */
  readonly size: number;
  /** Undefined when the whole file is sent. */
  readonly range: ByteRange | undefined;
  readonly stream: Readable;
}

/** Files and folders as one zip, made as it is read. */
export interface ZipDownload {
  /** `<folder>.zip` for one folder, else `<Files space name>.zip`. */
  readonly name: string;
  readonly stream: Readable;
}

interface FileToZip {
  readonly path: string;
  readonly zipPath: string;
  readonly size: number;
  readonly modifiedAt: Date | null;
}

interface WhatToZip {
  readonly files: FileToZip[];
  readonly emptyFolders: string[];
}

/** A file bigger than this needs the zip64 format when its size isn't known to yazl. */
const ZIP64_FROM_BYTES = 0xffff_0000;

/** The years a zip's DOS timestamp can hold. */
function holdsTimestamp(date: Date): boolean {
  const year = date.getUTCFullYear();
  return year >= 1980 && year <= 2107;
}

/**
 * Downloads (spec §2.17, "Downloads"): a file as it is, whole or one range, and files and folders
 * chosen together as one zip made as it is sent. A zip reads one file's stream at a time, only
 * when yazl needs it, so nothing is held whole in memory or on disk.
 */
@Injectable()
export class FilesSpaceDownloads {
  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly storages: FilesSpaceStorages,
    private readonly fileKinds: FileKinds,
  ) {}

  async content(filesSpaceId: string, entryId: string, asked?: RangeAsked): Promise<FileContent> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const entry = await this.writes.entryOf(filesSpace, entryId);
    if (entry.kind !== "file") {
      throw new FilesSpaceRefused([`${entry.name} is a folder; download it as a zip.`]);
    }
    // The storage stays the truth: the size is read now, not as the index last had it.
    return this.storages.withStorage(filesSpace, async (storage) => {
      const stat = await storage.stat(entry.path);
      if (stat?.kind !== "file") throw FilesSpaceNotFound.entry(filesSpace.name, entryId);
      const range = asked === undefined ? undefined : resolveRange(asked, stat.size);
      return {
        name: entry.name,
        mediaType: entry.mediaType,
        text: entry.text === true,
        size: stat.size,
        range,
        stream: await storage.read(entry.path, range),
      };
    });
  }

  /**
   * A file in the bin, such as one of a file's versions, read from its place in `.office/bin/`.
   * The bin keeps no judged kind, so its first bytes are judged as the index judges a file.
   */
  async binItemContent(
    filesSpaceId: string,
    binItemId: string,
    asked?: RangeAsked,
  ): Promise<FileContent> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const item = await this.writes.binItemOf(filesSpace, binItemId);
    if (item.kind !== "file") {
      throw new FilesSpaceRefused([`${item.name} is a folder; restore it to download it.`]);
    }
    return this.storages.withStorage(filesSpace, async (storage) => {
      const stat = await storage.stat(item.binPath);
      if (stat?.kind !== "file") {
        throw new FilesSpaceNotFound(
          `${item.wasAt}'s copy in the bin of ${filesSpace.name} is gone from the storage.`,
        );
      }
      const { mediaType, text } = await judgeFile(
        this.fileKinds,
        storage,
        item.binPath,
        item.name,
        stat.size,
      );
      const range = asked === undefined ? undefined : resolveRange(asked, stat.size);
      return {
        name: item.name,
        mediaType,
        text,
        size: stat.size,
        range,
        stream: await storage.read(item.binPath, range),
      };
    });
  }

  async zip(filesSpaceId: string, entryIds: readonly string[]): Promise<ZipDownload> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const entries: IndexedEntry[] = [];
    for (const id of new Set(entryIds)) {
      const entry = await this.writes.entryOf(filesSpace, id);
      if (entry.parentId === null) {
        throw new FilesSpaceRefused([`The root folder of ${filesSpace.name} can't be chosen.`]);
      }
      if (!isInOfficeFolder(entry.path)) entries.push(entry);
    }
    const what = await this.storages.withStorage(filesSpace, (storage) =>
      whatToZip(storage, entries),
    );
    const only = entries.length === 1 ? entries[0] : undefined;
    const name = `${only?.kind === "folder" ? only.name : filesSpace.name}.zip`;

    const zip = new yazl.ZipFile();
    const output = zip.outputStream as Readable;
    let reading: Readable | undefined;
    // A failure mid-zip (a storage that stops answering, a file gone) ends the download broken,
    // so the client never takes a truncated zip for a whole one; a client that leaves lets go of
    // the file being read.
    zip.on("error", (error: Error) => output.destroy(error));
    output.on("close", () => reading?.destroy());
    for (const folder of what.emptyFolders) zip.addEmptyDirectory(folder);
    for (const file of what.files) {
      zip.addReadStreamLazy(
        file.zipPath,
        {
          ...(file.modifiedAt !== null && holdsTimestamp(file.modifiedAt)
            ? { mtime: file.modifiedAt }
            : {}),
          ...(file.size >= ZIP64_FROM_BYTES ? { forceZip64Format: true } : {}),
        },
        (done) => {
          // yazl takes a node-style callback, so the promise's two ends call it.
          /* oxlint-disable promise/no-callback-in-promise, promise/always-return */
          this.storages
            .withStorage(filesSpace, (storage) => storage.read(file.path))
            .then(
              (stream) => {
                reading = stream;
                done(null, stream);
              },
              (error: unknown) => {
                done(error, Readable.from([]));
              },
            );
          /* oxlint-enable promise/no-callback-in-promise, promise/always-return */
        },
      );
    }
    zip.end();
    return { name, stream: output };
  }
}

/** The files below the chosen entries, each at its path from the entry's own folder. */
async function whatToZip(
  storage: FilesSpaceStorage,
  entries: readonly IndexedEntry[],
): Promise<WhatToZip> {
  const what: WhatToZip = { files: [], emptyFolders: [] };
  const taken = new Set<string>();
  for (const entry of entries) {
    const zipPath = free(entry.name, taken);
    if (entry.kind === "file") {
      const stat = await storage.stat(entry.path);
      what.files.push({
        path: entry.path,
        zipPath,
        size: stat?.size ?? entry.size,
        modifiedAt: stat?.modifiedAt ?? entry.modifiedAt,
      });
    } else {
      await addFolder(storage, entry.path, zipPath, what);
    }
  }
  return what;
}

async function addFolder(
  storage: FilesSpaceStorage,
  path: string,
  zipPath: string,
  what: WhatToZip,
): Promise<void> {
  const listings = await listWhole(storage, path);
  if (listings.length === 0) what.emptyFolders.push(zipPath);
  for (const listing of listings) {
    const own = `${path}/${listing.name}`;
    if (listing.kind === "folder") {
      await addFolder(storage, own, `${zipPath}/${listing.name}`, what);
    } else {
      what.files.push({
        path: own,
        zipPath: `${zipPath}/${listing.name}`,
        size: listing.size,
        modifiedAt: listing.modifiedAt,
      });
    }
  }
}

/** A top-level name no earlier chosen entry took: two chosen entries from different folders may share one. */
function free(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let number = 2; taken.has(candidate); number += 1) candidate = `${name} (${String(number)})`;
  taken.add(candidate);
  return candidate;
}
