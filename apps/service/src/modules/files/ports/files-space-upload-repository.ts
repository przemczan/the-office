import type { FilesSpaceUpload } from "../domain/upload.js";
import type { WriteToken } from "./files-space-storage.js";

/** The unfinished uploads (spec §2.17, "Writing in parts"), kept until completed, aborted or past their time. */
export abstract class FilesSpaceUploadRepository {
  abstract add(upload: FilesSpaceUpload): Promise<void>;

  /** An upload by its id, in its Files space. */
  abstract get(filesSpaceId: string, id: string): Promise<FilesSpaceUpload | undefined>;

  /** Keeps how many parts are written and the token the storage answered after the last. */
  abstract partsReceived(id: string, partsReceived: number, writeToken: WriteToken): Promise<void>;

  abstract remove(id: string): Promise<void>;

  /** Every unfinished upload of a Files space. */
  abstract ofFilesSpace(filesSpaceId: string): Promise<readonly FilesSpaceUpload[]>;

  /** Every upload past its time at `at`. */
  abstract expiredBy(at: Date): Promise<readonly FilesSpaceUpload[]>;
}
