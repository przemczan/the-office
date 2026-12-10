import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, rm, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Injectable } from "@nestjs/common";
import type { MadeBy } from "../domain/files-space-events.js";
import type { OnClash } from "../domain/files-space-records.js";
import { FilesSpaceNameTaken, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { pathRefusals, storedName } from "../domain/names.js";
import { OFFICE_FOLDER } from "../domain/office-folder.js";
import { partBytes, partCount, readableSize, UPLOAD_PART_BYTES } from "../domain/upload.js";
import type { IndexedEntry } from "../ports/files-space-index-repository.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { FilesSpaceSettingsStore } from "../ports/files-space-settings-store.js";
import { FilesSpaceFiles } from "./files-space-files.js";
import { listWhole } from "./files-space-index.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { FilesSpaceUploads } from "./files-space-uploads.js";
import { childPath, FilesSpaceWrites } from "./files-space-writes.js";
import {
  isGitFolderName,
  isMissing,
  madeFoldersUpTo,
  refusedUnlessOpenedAt,
  worktreePath,
} from "./worktree-paths.js";

/** A file or folder of a Files space copied to a path in the Task's worktree. */
export interface CopyToWorktreeGiven {
  readonly filesSpaceId: string;
  readonly entryId: string;
  /** The worktree's absolute path. */
  readonly worktree: string;
  /** From the worktree's root; nothing may be there yet. */
  readonly toPath: string;
}

/** What a copy into the worktree wrote. */
export interface CopiedToWorktree {
  /** From the worktree's root. */
  readonly path: string;
  readonly files: number;
  readonly folders: number;
  readonly bytes: number;
}

/** A file or folder of the Task's worktree saved into a folder of a Files space. */
export interface SaveToFilesSpaceGiven {
  readonly worktree: string;
  /** From the worktree's root. */
  readonly fromPath: string;
  readonly filesSpaceId: string;
  /** The folder it goes into; null for the root. */
  readonly folderId: string | null;
  readonly onClash: OnClash;
}

/** What a save wrote, and what it left. */
export interface SavedToFilesSpace {
  /** The file or folder saved, null when it was skipped onto a name already there. */
  readonly entry: IndexedEntry | null;
  readonly files: number;
  readonly folders: number;
  /** The paths in the Files space skipped onto a name already there. */
  readonly skipped: readonly string[];
  /** The worktree's symbolic links and special files a folder held, left out, from its root. */
  readonly leftOut: readonly string[];
}

/** A file to copy, from the copied folder, `/`-separated; a folder to make, alike. */
interface StorageTree {
  readonly files: { readonly path: string; readonly from: string; readonly size: number }[];
  readonly folders: string[];
}

/** A worktree's file or folder as it is read for a save. */
type WorktreeNode =
  | {
      readonly kind: "file";
      readonly name: string;
      readonly absolute: string;
      /** From the worktree's root. */
      readonly relative: string;
      readonly size: number;
      /** Which file it is, so one swapped since it was read is refused. */
      readonly dev: number;
      readonly ino: number;
    }
  | {
      readonly kind: "folder";
      readonly name: string;
      readonly absolute: string;
      readonly children: readonly WorktreeNode[];
    };

/**
 * Carries files between a Files space and the Task's worktree (spec §2.17, "Reaching a Files space
 * from a worktree"), the only way an Agent's session does. `copyToWorktree` writes plain worktree
 * files, never over one there; `saveToFilesSpace` uploads through `FilesSpaceUploads`, the users'
 * write path, so the name rule, a name already there, the bin and Unreachable rule it alike. Each
 * file is at most the Upload size limit, every one checked before any is written; no symbolic link
 * is ever followed, and nothing outside the worktree or in its `.git` is reached.
 */
@Injectable()
export class FilesSpaceWorktrees {
  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly storages: FilesSpaceStorages,
    private readonly uploads: FilesSpaceUploads,
    private readonly files: FilesSpaceFiles,
    private readonly settings: FilesSpaceSettingsStore,
  ) {}

  /**
   * Copies a file or folder to `toPath` in the worktree, making the folders up to it. Refused onto
   * a path already there, and when any file is over the Upload size limit; a copy that fails
   * halfway removes what it wrote.
   */
  async copyToWorktree(given: CopyToWorktreeGiven): Promise<CopiedToWorktree> {
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const entry = await this.writes.entryOf(filesSpace, given.entryId);
    const target = await worktreePath(given.worktree, given.toPath);
    if (target.existing === target.parts.length) {
      throw new FilesSpaceRefused([
        `${target.relative} is already in the worktree; copy to a path that isn't there yet.`,
      ]);
    }
    if (!target.reachesFolder) {
      throw new FilesSpaceRefused([
        `${target.parts.slice(0, target.existing).join("/")} in the worktree is a file, not a folder.`,
      ]);
    }
    const { uploadSizeLimit } = await this.settings.read();
    return this.storages.withStorage(filesSpace, async (storage) => {
      const tree = await storageTree(storage, entry);
      refuseOverLimit(
        tree.files.map(({ path, size }) => ({ path: path === "" ? entry.name : path, size })),
        uploadSizeLimit,
      );
      // What this copy made first, removed should it fail; never what was there or written
      // meanwhile by another.
      let made = await madeFoldersUpTo(target);
      try {
        if (entry.kind === "file") {
          const [file] = tree.files;
          if (file) {
            const handle = await newFile(target.absolute, target.relative);
            made ??= target.absolute;
            await copiedFile(storage, file.from, handle, uploadSizeLimit);
          }
        } else {
          await newFolder(target.absolute, target.relative);
          made ??= target.absolute;
          for (const folder of tree.folders) await mkdir(join(target.absolute, folder));
          for (const file of tree.files) {
            const handle = await newFile(
              join(target.absolute, file.path),
              `${target.relative}/${file.path}`,
            );
            await copiedFile(storage, file.from, handle, uploadSizeLimit);
          }
        }
      } catch (error) {
        if (made !== undefined) await rm(made, { recursive: true, force: true });
        throw error;
      }
      return {
        path: target.relative,
        files: tree.files.length,
        folders: entry.kind === "folder" ? tree.folders.length + 1 : 0,
        bytes: tree.files.reduce((sum, { size }) => sum + size, 0),
      };
    });
  }

  /**
   * Saves a file or folder of the worktree into a folder of the Files space, a folder with all it
   * holds, each name already there answered by `onClash`: Replace sends a file there to the bin
   * and saves into a folder there, Keep both lands at a numbered name, Skip leaves it. The
   * worktree's symbolic links and special files are left out, never followed; refused when the
   * path itself is one, and when any file is over the Upload size limit, before anything is sent.
   */
  async saveToFilesSpace(given: SaveToFilesSpaceGiven, madeBy: MadeBy): Promise<SavedToFilesSpace> {
    const source = await worktreePath(given.worktree, given.fromPath);
    if (source.existing < source.parts.length) {
      throw new FilesSpaceRefused([`${source.relative} isn't in the worktree.`]);
    }
    const leftOut: string[] = [];
    const node = await worktreeNode(source.absolute, source.relative, leftOut);
    if (node === undefined) {
      throw new FilesSpaceRefused([
        `${source.relative} is neither a file nor a folder, so it can't be saved.`,
      ]);
    }
    const { uploadSizeLimit } = await this.settings.read();
    refuseOverLimit(filesOf(node, source.relative), uploadSizeLimit);
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const into = await this.writes.folderOf(filesSpace, given.folderId);
    refuseBadNames(node, into.path, source.relative);
    const saving = { filesSpaceId: filesSpace.id, onClash: given.onClash, madeBy };
    const counts = { files: 0, folders: 0, skipped: [] as string[] };
    const entry = await this.saved(node, into, saving, counts);
    return { entry, ...counts, leftOut };
  }

  private async saved(
    node: WorktreeNode,
    into: IndexedEntry,
    saving: Saving,
    counts: { files: number; folders: number; skipped: string[] },
  ): Promise<IndexedEntry | null> {
    const saved =
      node.kind === "file"
        ? await this.savedFile(node, into.id, saving)
        : await this.savedFolder(node.name, into, saving);
    if (saved === null) {
      counts.skipped.push(childPath(into.path, storedName(node.name)));
      return null;
    }
    if (node.kind === "file") {
      counts.files += 1;
      return saved;
    }
    counts.folders += 1;
    for (const child of node.children) await this.saved(child, saved, saving, counts);
    return saved;
  }

  /** A folder to save into: Replace saves into the folder there, else made as `onClash` says. */
  private async savedFolder(
    name: string,
    into: IndexedEntry,
    { filesSpaceId, onClash, madeBy }: Saving,
  ): Promise<IndexedEntry | null> {
    if (onClash === "replace") {
      const there = await this.writes.entryAt(filesSpaceId, childPath(into.path, storedName(name)));
      if (there?.kind === "folder") return there;
    }
    return this.files.makeFolder(
      {
        filesSpaceId,
        folderId: into.id,
        name,
        onClash: onClash === "replace" ? "keep-both" : onClash,
      },
      madeBy,
    );
  }

  /** A file uploaded in parts, as a user's upload is; null when skipped onto a name already there. */
  private async savedFile(
    file: Extract<WorktreeNode, { kind: "file" }>,
    folderId: string,
    { filesSpaceId, onClash, madeBy }: Saving,
  ): Promise<IndexedEntry | null> {
    let upload;
    try {
      upload = await this.uploads.begin(
        {
          filesSpaceId,
          folderId,
          name: file.name,
          size: file.size,
          onClash: onClash === "skip" ? "ask" : onClash,
        },
        madeBy,
      );
    } catch (error) {
      if (onClash === "skip" && error instanceof FilesSpaceNameTaken) return null;
      throw error;
    }
    try {
      const handle = await openedAsRead(file);
      try {
        for (let part = 1; part <= partCount(file.size); part += 1) {
          const bytes = partBytes(file.size, part);
          const content = new Uint8Array(bytes);
          const { bytesRead } = await handle.read(
            content,
            0,
            bytes,
            (part - 1) * UPLOAD_PART_BYTES,
          );
          if (bytesRead !== bytes) throw changedWhileSaved(file);
          await this.uploads.part({ filesSpaceId, uploadId: upload.id, part, content }, madeBy);
        }
      } finally {
        await handle.close();
      }
      return await this.uploads.complete(filesSpaceId, upload.id, onClash, madeBy);
    } catch (error) {
      await this.uploads.abort(filesSpaceId, upload.id).catch(() => undefined);
      throw error;
    }
  }
}

interface Saving {
  readonly filesSpaceId: string;
  readonly onClash: OnClash;
  readonly madeBy: MadeBy;
}

/**
 * Opens a worktree file to save it, refused unless it is still the very file read: O_NOFOLLOW so a
 * link put in its place is never followed, O_NONBLOCK so a pipe put there can't hold the call, and
 * its device and inode compared, so nothing swapped in since, through a folder on the way too, is
 * read.
 */
async function openedAsRead(file: Extract<WorktreeNode, { kind: "file" }>): Promise<FileHandle> {
  let handle: FileHandle;
  try {
    handle = await open(
      file.absolute,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
  } catch (error) {
    // ELOOP: a symbolic link was put in its place.
    if ((error as { code?: unknown }).code === "ELOOP" || isMissing(error)) {
      throw changedWhileSaved(file);
    }
    throw error;
  }
  const stats = await handle.stat().catch(async (error: unknown) => {
    await handle.close();
    throw error;
  });
  if (!stats.isFile() || stats.dev !== file.dev || stats.ino !== file.ino) {
    await handle.close();
    throw changedWhileSaved(file);
  }
  // The walk's lstat follows a folder on the way swapped for a link as the open does, so the dev
  // and inode alone match a file outside the worktree; only where it opened tells.
  await refusedUnlessOpenedAt(handle, file.absolute, file.relative);
  return handle;
}

function changedWhileSaved(file: Extract<WorktreeNode, { kind: "file" }>): FilesSpaceRefused {
  return new FilesSpaceRefused([
    `${file.relative} changed in the worktree while it was saved; save it again.`,
  ]);
}

/**
 * Refuses, before anything is sent, when any name the save would land at breaks the name rule
 * (spec §2.17, "Names"), so a folder is never left saved in part.
 */
function refuseBadNames(node: WorktreeNode, intoPath: string, relative: string): void {
  const broken: string[] = [];
  const visit = (each: WorktreeNode, into: string, shown: string) => {
    const path = childPath(into, storedName(each.name));
    const refusals = pathRefusals(path);
    if (refusals.length > 0) broken.push(`${shown}: ${refusals.join(" ")}`);
    if (each.kind === "folder") {
      for (const child of each.children) visit(child, path, `${shown}/${child.name}`);
    }
  };
  visit(node, intoPath, relative);
  if (broken.length === 0) return;
  const more = broken.length > 3 ? [`And ${broken.length - 3} more.`] : [];
  throw new FilesSpaceRefused([
    "Not done: these names break the Files space's name rule, so nothing was saved.",
    ...broken.slice(0, 3),
    ...more,
  ]);
}

/** Refuses, before anything is written, when any file is over the Upload size limit. */
function refuseOverLimit(
  files: readonly { readonly path: string; readonly size: number }[],
  limit: number,
): void {
  const over = files.filter(({ size }) => size > limit);
  if (over.length === 0) return;
  const named = over
    .slice(0, 3)
    .map(({ path, size }) => `${path} (${readableSize(size)})`)
    .join(", ");
  const more = over.length > 3 ? ` and ${over.length - 3} more` : "";
  throw new FilesSpaceRefused([
    `Not done: ${named}${more} ${over.length === 1 ? "is" : "are"} over the Upload size limit of ${readableSize(limit)}, so nothing was carried.`,
  ]);
}

/** Every file of an entry in the storage, and every folder below a folder, read now. */
async function storageTree(storage: FilesSpaceStorage, entry: IndexedEntry): Promise<StorageTree> {
  if (entry.kind === "file") {
    const stat = await storage.stat(entry.path);
    if (stat?.kind !== "file") {
      throw new FilesSpaceRefused([`${entry.path} isn't in its Files space's storage now.`]);
    }
    return { files: [{ path: "", from: entry.path, size: stat.size }], folders: [] };
  }
  const tree: StorageTree = { files: [], folders: [] };
  const queue = [""];
  for (let folder = queue.shift(); folder !== undefined; folder = queue.shift()) {
    const from = folder === "" ? entry.path : childPath(entry.path, folder);
    for (const listing of await listWhole(storage, from)) {
      if (from === "" && listing.name === OFFICE_FOLDER) continue;
      const path = childPath(folder, listing.name);
      if (!isPlainName(listing.name)) {
        throw new FilesSpaceRefused([
          `${childPath(entry.path, path)} has a name no worktree path takes, so nothing was copied.`,
        ]);
      }
      if (isGitFolderName(listing.name)) {
        throw new FilesSpaceRefused([
          `${childPath(entry.path, path)} is a .git folder, which only git writes in the worktree, so nothing was copied; copy the files beside it one by one.`,
        ]);
      }
      if (listing.kind === "folder") {
        tree.folders.push(path);
        queue.push(path);
      } else {
        tree.files.push({ path, from: childPath(from, listing.name), size: listing.size });
      }
    }
  }
  return tree;
}

/**
 * Opens a new file at `target`, a path nothing holds (`wx`: a file or a link put there meanwhile is
 * refused, never followed nor written over), and refuses it unless it opened at `target` itself, so
 * a folder on the way swapped for a link meanwhile never leads the copy out of the worktree.
 * `shown` names it from the worktree's root.
 */
async function newFile(target: string, shown: string): Promise<FileHandle> {
  let handle: FileHandle;
  try {
    handle = await open(target, "wx");
  } catch (error) {
    throw writtenMeanwhile(error, shown);
  }
  await refusedUnlessOpenedAt(handle, target, shown);
  return handle;
}

/** Makes a new folder at `target`, refused when anything is there meanwhile. */
async function newFolder(target: string, shown: string): Promise<void> {
  try {
    await mkdir(target);
  } catch (error) {
    throw writtenMeanwhile(error, shown);
  }
}

function writtenMeanwhile(error: unknown, shown: string): unknown {
  return (error as { code?: unknown }).code === "EEXIST"
    ? new FilesSpaceRefused([
        `${shown} was written in the worktree meanwhile; copy again to a path that isn't there yet.`,
      ])
    : error;
}

/**
 * Writes one file of the storage into `handle`, a file this copy made, stopping at the Upload size
 * limit should it grow; the handle is closed whatever happens.
 */
async function copiedFile(
  storage: FilesSpaceStorage,
  from: string,
  handle: FileHandle,
  limit: number,
): Promise<void> {
  let written = 0;
  const capped = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      written += chunk.byteLength;
      if (written > limit) {
        done(
          new FilesSpaceRefused([`${from} grew over the Upload size limit while it was copied.`]),
        );
        return;
      }
      done(null, chunk);
    },
  });
  try {
    await pipeline(await storage.read(from), capped, handle.createWriteStream());
  } finally {
    // The stream closes the handle as it ends; closing it again is harmless, and needed when
    // reading the storage failed before the stream took it.
    await handle.close().catch(() => undefined);
  }
}

/** A name that is one plain part of a path: never empty, `.`, `..`, nor holding `/` or NUL. */
function isPlainName(name: string): boolean {
  return name !== "" && name !== "." && name !== ".." && !/[/\0]/u.test(name);
}

/**
 * A worktree's file or folder, read by `lstat` alone: a symbolic link or a special file inside a
 * folder is left out, named in `leftOut`; undefined for the path itself being neither.
 */
async function worktreeNode(
  absolute: string,
  relative: string,
  leftOut: string[],
): Promise<WorktreeNode | undefined> {
  const stats = await lstat(absolute);
  const name = relative.slice(relative.lastIndexOf("/") + 1);
  if (stats.isFile()) {
    return {
      kind: "file",
      name,
      absolute,
      relative,
      size: stats.size,
      dev: stats.dev,
      ino: stats.ino,
    };
  }
  if (!stats.isDirectory()) return undefined;
  const children: WorktreeNode[] = [];
  const names = (
    await readdir(absolute).catch((error: unknown) => {
      if (isMissing(error)) return [];
      throw error;
    })
  ).toSorted();
  for (const child of names) {
    const childRelative = `${relative}/${child}`;
    const node = await worktreeNode(join(absolute, child), childRelative, leftOut);
    if (node === undefined) leftOut.push(childRelative);
    else children.push(node);
  }
  return { kind: "folder", name, absolute, children };
}

/** Every file of a worktree node, by its path from the worktree's root. */
function filesOf(
  node: WorktreeNode,
  relative: string,
): { readonly path: string; readonly size: number }[] {
  if (node.kind === "file") return [{ path: relative, size: node.size }];
  return node.children.flatMap((child) => filesOf(child, `${relative}/${child.name}`));
}
