import type { FilesSpaceUpload } from "../domain/upload.js";
import type { WriteToken } from "./files-space-storage.js";
import { FilesSpaceUploadRepository } from "./files-space-upload-repository.js";

/** The unfinished uploads in memory. */
export class FilesSpaceUploadRepositoryForTests extends FilesSpaceUploadRepository {
  readonly uploads = new Map<string, FilesSpaceUpload>();

  add(upload: FilesSpaceUpload): Promise<void> {
    this.uploads.set(upload.id, upload);
    return Promise.resolve();
  }

  get(filesSpaceId: string, id: string): Promise<FilesSpaceUpload | undefined> {
    const upload = this.uploads.get(id);
    return Promise.resolve(upload?.filesSpaceId === filesSpaceId ? upload : undefined);
  }

  partsReceived(id: string, partsReceived: number, writeToken: WriteToken): Promise<void> {
    const upload = this.uploads.get(id);
    if (upload !== undefined) this.uploads.set(id, { ...upload, partsReceived, writeToken });
    return Promise.resolve();
  }

  remove(id: string): Promise<void> {
    this.uploads.delete(id);
    return Promise.resolve();
  }

  ofFilesSpace(filesSpaceId: string): Promise<readonly FilesSpaceUpload[]> {
    return Promise.resolve(
      [...this.uploads.values()].filter((upload) => upload.filesSpaceId === filesSpaceId),
    );
  }

  expiredBy(at: Date): Promise<readonly FilesSpaceUpload[]> {
    return Promise.resolve(
      [...this.uploads.values()].filter(({ expiresAt }) => expiresAt.getTime() <= at.getTime()),
    );
  }
}
