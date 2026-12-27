import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { FilesSpace } from "../domain/files-space.js";
import { FilesSpaceFileUploaded, type MadeBy } from "../domain/files-space-events.js";
import type { OnClash } from "../domain/files-space-records.js";
import {
  FilesSpaceFull,
  FilesSpaceNotFound,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { storedName } from "../domain/names.js";
import { StorageFailure } from "../domain/storage-failure.js";
import {
  completeRefusals,
  partRefusals,
  readableSize,
  UNFINISHED_UPLOADS_SWEEP_EVERY_MS,
  UPLOAD_PART_BYTES,
  uploadExpiresAt,
  type FilesSpaceUpload,
  type UploadOnClash,
} from "../domain/upload.js";
import type { IndexedEntry } from "../ports/files-space-index-repository.js";
import { FilesSpaceSettingsStore } from "../ports/files-space-settings-store.js";
import { FilesSpaceUploadRepository } from "../ports/files-space-upload-repository.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { childPath, FilesSpaceWrites, parentPath } from "./files-space-writes.js";

/** The job that drops unfinished uploads past their time. */
export const UNFINISHED_UPLOADS_SWEEP = "files-space-unfinished-uploads";

/** A file to upload in parts into a folder by its id (null for the root). */
export interface UploadToBegin {
  readonly filesSpaceId: string;
  readonly folderId: string | null;
  readonly name: string;
  readonly size: number;
  readonly onClash: UploadOnClash;
}

/** One part of an upload, by its number from 1. */
export interface UploadPart {
  readonly filesSpaceId: string;
  readonly uploadId: string;
  readonly part: number;
  readonly content: Uint8Array;
}

/**
 * A user's uploads in parts (spec §2.17, "Uploads", "Writing in parts"): refused over the Upload
 * size limit before any part is sent, each part handed to the storage at once, completed through
 * the write gate, which answers a name already there and a full storage. Parts go one after
 * another, so a broken upload resumes after the parts received; an unfinished upload never shows
 * in its folder, and one past its time is dropped by an hourly sweep.
 */
@Injectable()
export class FilesSpaceUploads implements OnApplicationBootstrap {
  private readonly logger = new Logger(FilesSpaceUploads.name);

  constructor(
    private readonly writes: FilesSpaceWrites,
    private readonly storages: FilesSpaceStorages,
    private readonly uploads: FilesSpaceUploadRepository,
    private readonly settings: FilesSpaceSettingsStore,
    private readonly schedule: Schedule,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule.every(UNFINISHED_UPLOADS_SWEEP, UNFINISHED_UPLOADS_SWEEP_EVERY_MS, () =>
      this.sweep(),
    );
  }

  /**
   * Begins an upload: refused over the Upload size limit, naming it, when the name breaks the rule,
   * and on a name already there unless `onClash` answers it (`FilesSpaceNameTaken`).
   */
  async begin(given: UploadToBegin, madeBy: MadeBy): Promise<FilesSpaceUpload> {
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const name = storedName(given.name);
    const { uploadSizeLimit } = await this.settings.read();
    if (given.size > uploadSizeLimit) {
      throw new FilesSpaceRefused([
        `${name} is ${readableSize(given.size)}, over the Upload size limit of ${readableSize(uploadSizeLimit)}.`,
      ]);
    }
    const folder = await this.writes.folderOf(filesSpace, given.folderId);
    const path = childPath(folder.path, name);
    const id = randomUUID();
    const startedAt = this.schedule.now();
    await this.writes.write({ filesSpace, paths: [path] }, madeBy, async (storage) => {
      // Only to ask about a name already there now; completing answers it again where it lands.
      await this.writes.landing(filesSpace, storage, folder.path, name, given.onClash, "file");
      const writeToken = await storage.beginWrite(path, {
        mode: "if-free",
        size: given.size,
        partSize: UPLOAD_PART_BYTES,
      });
      try {
        await this.uploads.add({
          id,
          filesSpaceId: filesSpace.id,
          path,
          size: given.size,
          partsReceived: 0,
          writeToken,
          onClash: given.onClash,
          startedBy: madeBy.author,
          startedAt,
          expiresAt: uploadExpiresAt(startedAt),
        });
      } catch (error) {
        await storage.abortWrite(writeToken).catch(() => undefined);
        throw error;
      }
    });
    return this.uploadOf(filesSpace, id);
  }

  /** An unfinished upload as it is, with its parts received, so a broken one resumes. */
  async get(filesSpaceId: string, uploadId: string): Promise<FilesSpaceUpload> {
    return this.uploadOf(await this.writes.filesSpaceOf(filesSpaceId), uploadId);
  }

  /**
   * Hands a part to the storage and keeps the token it answers. The next part, or one received
   * already sent again, which replaces it; a part past the next one is refused, so parts received
   * are always 1 to `partsReceived`. A full storage drops the upload.
   */
  async part(given: UploadPart, madeBy: MadeBy): Promise<FilesSpaceUpload> {
    const filesSpace = await this.writes.filesSpaceOf(given.filesSpaceId);
    const held = await this.uploadOf(filesSpace, given.uploadId);
    return this.droppedWhenFull(filesSpace, held, () =>
      this.writes.write({ filesSpace, paths: [held.path] }, madeBy, async (storage) => {
        // Read again holding the path, so two parts sent at once each see the other's count.
        const upload = await this.uploadOf(filesSpace, given.uploadId);
        const refusals = partRefusals(
          upload,
          nameOf(upload.path),
          given.part,
          given.content.byteLength,
        );
        if (refusals.length > 0) throw new FilesSpaceRefused(refusals);
        const content = Buffer.from(
          given.content.buffer,
          given.content.byteOffset,
          given.content.byteLength,
        );
        const writeToken = await storage.writePart(
          upload.writeToken,
          given.part,
          Readable.from([content]),
        );
        const partsReceived = Math.max(upload.partsReceived, given.part);
        await this.uploads.partsReceived(upload.id, partsReceived, writeToken);
        return { ...upload, partsReceived, writeToken };
      }),
    );
  }

  /**
   * Puts the file in place once every part is there, answering a name already there with
   * `onClash`, else the begin's answer: Replace sends the file there to the bin as a version, Keep
   * both lands at a numbered name, Skip drops the upload and answers null. A full storage drops it.
   */
  async complete(
    filesSpaceId: string,
    uploadId: string,
    onClash: OnClash | undefined,
    madeBy: MadeBy,
  ): Promise<IndexedEntry | null> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    const held = await this.uploadOf(filesSpace, uploadId);
    const folder = await this.folderAt(filesSpace, parentPath(held.path));
    const name = nameOf(held.path);
    const landed = await this.droppedWhenFull(filesSpace, held, () =>
      this.writes.write({ filesSpace, paths: [held.path] }, madeBy, async (storage) => {
        const upload = await this.uploadOf(filesSpace, uploadId);
        const refusals = completeRefusals(upload, name);
        if (refusals.length > 0) throw new FilesSpaceRefused(refusals);
        const landing = await this.writes.landing(
          filesSpace,
          storage,
          folder.path,
          name,
          onClash ?? upload.onClash,
          "file",
        );
        if (landing.kind === "skip") {
          await storage.abortWrite(upload.writeToken);
          await this.uploads.remove(upload.id);
          return null;
        }
        const written = await this.writes.landFile(
          filesSpace,
          storage,
          folder,
          landing,
          madeBy,
          () =>
            Promise.resolve({
              complete: () => storage.completeWrite(upload.writeToken, landing.path),
              // Its parts stay, so the upload can be completed again.
              abort: () => Promise.resolve(),
            }),
        );
        await this.uploads.remove(upload.id);
        return written;
      }),
    );
    if (landed === null) return null;
    const { entry, replaced } = landed;
    await this.writes.recorded(
      {
        change: "upload",
        entryId: entry.id,
        path: entry.path,
        toPath: null,
        detail: { folderId: entry.parentId, ...(replaced && { replaced }) },
      },
      new FilesSpaceFileUploaded(filesSpace.id, entry.id, entry.path, replaced, madeBy),
    );
    return entry;
  }

  /** Cancels an upload: its parts are dropped on the storage, then the upload is forgotten. */
  async abort(filesSpaceId: string, uploadId: string): Promise<void> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    await this.drop(filesSpace, await this.uploadOf(filesSpace, uploadId));
  }

  /**
   * Aborts every unfinished upload of a Files space, as its copy to a new storage starts (spec
   * §2.17, "The copy"). One whose storage fails is forgotten all the same, left to the storage.
   */
  async abortAll(filesSpaceId: string): Promise<void> {
    const filesSpace = await this.writes.filesSpaceOf(filesSpaceId);
    for (const upload of await this.uploads.ofFilesSpace(filesSpaceId)) {
      try {
        await this.drop(filesSpace, upload);
      } catch (error) {
        this.logger.warn(
          `The unfinished upload ${upload.id} of ${upload.path} in ${filesSpace.name} couldn't be aborted: ${String(error)}`,
        );
        await this.uploads.remove(upload.id);
      }
    }
  }

  /**
   * Drops every upload past its time (spec §2.17 Defaults, "Unfinished uploads"). One whose storage
   * fails is kept, and tried again at the next sweep.
   */
  async sweep(): Promise<void> {
    for (const upload of await this.uploads.expiredBy(this.schedule.now())) {
      try {
        await this.drop(await this.writes.filesSpaceOf(upload.filesSpaceId), upload);
      } catch (error) {
        this.logger.warn(
          `The unfinished upload ${upload.id} of ${upload.path} couldn't be dropped: ${String(error)}`,
        );
      }
    }
  }

  private async uploadOf(filesSpace: FilesSpace, uploadId: string): Promise<FilesSpaceUpload> {
    const upload = await this.uploads.get(filesSpace.id, uploadId);
    if (upload === undefined) throw FilesSpaceNotFound.upload(filesSpace.name, uploadId);
    return upload;
  }

  private async folderAt(filesSpace: FilesSpace, path: string): Promise<IndexedEntry> {
    if (path === "") return this.writes.folderOf(filesSpace, null);
    const folder = await this.writes.entryAt(filesSpace.id, path);
    if (folder?.kind !== "folder") throw FilesSpaceNotFound.entry(filesSpace.name, path);
    return folder;
  }

  /**
   * Runs a step of an upload, dropping the upload's parts when the storage refuses it as full
   * (spec §2.17, "A full storage"); the gate has already refused it, naming the Files space.
   */
  private async droppedWhenFull<Result>(
    filesSpace: FilesSpace,
    upload: FilesSpaceUpload,
    step: () => Promise<Result>,
  ): Promise<Result> {
    try {
      return await step();
    } catch (error) {
      if (error instanceof FilesSpaceFull) {
        const latest = (await this.uploads.get(filesSpace.id, upload.id)) ?? upload;
        await this.drop(filesSpace, latest).catch((dropError: unknown) => {
          this.logger.warn(
            `The parts of ${upload.path} in ${filesSpace.name} are left to the sweep: ${String(dropError)}`,
          );
        });
      }
      throw error;
    }
  }

  /** Aborts the write on the storage, a write it no longer knows counting as dropped, then forgets it. */
  private async drop(filesSpace: FilesSpace, upload: FilesSpaceUpload): Promise<void> {
    try {
      await this.storages.withStorage(filesSpace, (storage) =>
        storage.abortWrite(upload.writeToken),
      );
    } catch (error) {
      if (!(error instanceof StorageFailure) || error.kind !== "not-found") throw error;
    }
    await this.uploads.remove(upload.id);
  }
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}
