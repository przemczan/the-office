import { Readable } from "node:stream";
import { FilesSpaceRefused } from "../domain/files-space-refused.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { UPLOAD_PART_BYTES } from "../domain/upload.js";
import {
  FilesSpaceStorage,
  type ByteRange,
  type OnTransferProgress,
  type SpaceLeft,
  type StorageListPage,
  type StorageStat,
  type WriteStart,
  type WriteToken,
} from "../ports/files-space-storage.js";

/** What a copy between two storages tells as it goes. */
export interface CopyProgress {
  bytesDone(count: number): Promise<void>;
  fileDone(): Promise<void>;
}

/**
 * Copies one file to a free name of another storage in parts, then checks the size written (spec
 * §2.17, "The storage port"); answers what was written. A failure leaves nothing at the name it was
 * written to.
 */
export async function copyAcross(
  source: FilesSpaceStorage,
  fromPath: string,
  target: FilesSpaceStorage,
  toPath: string,
  size: number,
  progress: CopyProgress,
): Promise<StorageStat> {
  const partSize = UPLOAD_PART_BYTES;
  let token: WriteToken = await target.beginWrite(toPath, { mode: "if-free", size, partSize });
  let completed = false;
  try {
    const parts = Math.max(1, Math.ceil(size / partSize));
    for (let number = 1; number <= parts; number += 1) {
      const start = (number - 1) * partSize;
      const end = Math.min(size, start + partSize) - 1;
      const part = size === 0 ? Readable.from([]) : await source.read(fromPath, { start, end });
      token = await target.writePart(token, number, part);
      await progress.bytesDone(end - start + 1);
    }
    await target.completeWrite(token);
    completed = true;
    const written = await target.stat(toPath);
    if (written?.kind !== "file" || written.size !== size) {
      throw new FilesSpaceRefused([
        `The copy of ${fromPath} holds ${written?.size ?? 0} bytes, not its ${size}; nothing was copied.`,
      ]);
    }
    await progress.fileDone();
    return written;
  } catch (error) {
    if (completed) await target.delete(toPath).catch(() => undefined);
    else await target.abortWrite(token).catch(() => undefined);
    throw error;
  }
}

/**
 * A storage whose failures are answered as another error: in a write across two storages, the
 * write gate opens one inside the other, and would otherwise take one's failures for the other's.
 * A failure already naming its Files space goes on as it is.
 */
export class StorageFailuresAs extends FilesSpaceStorage {
  constructor(
    private readonly storage: FilesSpaceStorage,
    private readonly as: (failure: StorageFailure) => Error,
  ) {
    super();
  }

  list(path: string, cursor?: string): Promise<StorageListPage> {
    return this.answering(() => this.storage.list(path, cursor));
  }

  stat(path: string): Promise<StorageStat | undefined> {
    return this.answering(() => this.storage.stat(path));
  }

  read(path: string, range?: ByteRange): Promise<Readable> {
    return this.answering(() => this.storage.read(path, range));
  }

  beginWrite(path: string, start: WriteStart): Promise<WriteToken> {
    return this.answering(() => this.storage.beginWrite(path, start));
  }

  writePart(token: WriteToken, partNumber: number, part: Readable): Promise<WriteToken> {
    return this.answering(() => this.storage.writePart(token, partNumber, part));
  }

  completeWrite(token: WriteToken, path?: string): Promise<void> {
    return this.answering(() => this.storage.completeWrite(token, path));
  }

  abortWrite(token: WriteToken): Promise<void> {
    return this.answering(() => this.storage.abortWrite(token));
  }

  makeFolder(path: string): Promise<void> {
    return this.answering(() => this.storage.makeFolder(path));
  }

  move(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return this.answering(() => this.storage.move(from, to, onProgress));
  }

  copy(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return this.answering(() => this.storage.copy(from, to, onProgress));
  }

  delete(path: string): Promise<void> {
    return this.answering(() => this.storage.delete(path));
  }

  spaceLeft(): Promise<SpaceLeft> {
    return this.answering(() => this.storage.spaceLeft());
  }

  private async answering<Result>(call: () => Promise<Result>): Promise<Result> {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof StorageFailure) || error instanceof FilesSpaceStorageFailure) {
        throw error;
      }
      throw this.as(error);
    }
  }
}
