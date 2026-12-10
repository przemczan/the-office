import type { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { FileKinds } from "../ports/file-kinds.js";
import type { IndexedEntry } from "../ports/files-space-index-repository.js";
import { FilesSpaceIndex, judgeFile } from "./files-space-index.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { FilesSpaceWrites, parentPath } from "./files-space-writes.js";

/** A file to read: by its id, or by its path from its Files space's root. */
export type FileAsked = { readonly entryId: string } | { readonly path: string };

/**
 * A file as an Agent reads it, stat'd now: its size and change tag as its storage has them, its
 * kind as judged, and its bytes opened on demand, as many times as the reading needs.
 */
export interface FileToRead {
  readonly filesSpaceName: string;
  readonly entry: IndexedEntry;
  readonly size: number;
  readonly modifiedAt: Date | null;
  /** What a write over it gives, so a change since is refused. */
  readonly changeTag: string | null;
  readonly mediaType: string;
  readonly text: boolean;
  open(): Promise<Readable>;
}

/**
 * Reading a Files space's file for `read_files_space_file` (spec §2.17, "The Files space's Office
 * tools"): found by its id or its path, its folder read again when the index doesn't hold the
 * path, then stat'd, so the size and change tag are the storage's now.
 */
@Injectable()
export class FilesSpaceFileReads {
  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly storages: FilesSpaceStorages,
    private readonly index: FilesSpaceIndex,
    private readonly fileKinds: FileKinds,
  ) {}

  async fileToRead(filesSpaceId: string, asked: FileAsked): Promise<FileToRead> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const entry =
      "entryId" in asked
        ? await this.writes.entryOf(filesSpace, asked.entryId)
        : await this.entryAtPath(filesSpaceId, asked.path);
    if (entry.kind !== "file") {
      throw new FilesSpaceRefused([
        `${entry.path === "" ? "The root" : entry.path} is a folder; list it with list_files_space_folder.`,
      ]);
    }
    return this.storages.withStorage(filesSpace, async (storage) => {
      const stat = await storage.stat(entry.path);
      if (stat?.kind !== "file") throw FilesSpaceNotFound.entry(filesSpace.name, entry.path);
      const kind =
        entry.mediaType !== null && entry.text !== null && stat.changeTag === entry.changeTag
          ? { mediaType: entry.mediaType, text: entry.text }
          : await judgeFile(this.fileKinds, storage, entry.path, entry.name, stat.size);
      return {
        filesSpaceName: filesSpace.name,
        entry,
        size: stat.size,
        modifiedAt: stat.modifiedAt,
        changeTag: stat.changeTag,
        mediaType: kind.mediaType,
        text: kind.text,
        open: () => this.storages.withStorage(filesSpace, (opened) => opened.read(entry.path)),
      };
    });
  }

  /** The entry at a path, its folder read again from the storage when the index doesn't hold it. */
  private async entryAtPath(filesSpaceId: string, given: string): Promise<IndexedEntry> {
    const path = given.replace(/^\/+|\/+$/g, "");
    const found = await this.writes.entryAt(filesSpaceId, path);
    if (found !== undefined) return found;
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const folder = await this.writes.entryAt(filesSpaceId, parentPath(path));
    if (folder?.kind === "folder") {
      await this.index.refreshFolder(filesSpace, folder.id);
      const read = await this.writes.entryAt(filesSpaceId, path);
      if (read !== undefined) return read;
    }
    throw FilesSpaceNotFound.entry(filesSpace.name, path);
  }
}
