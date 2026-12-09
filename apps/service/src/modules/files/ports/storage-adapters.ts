import type { CredentialField, StorageSettings } from "../domain/files-space-records.js";
import type { StorageIdentity } from "../domain/storage-place.js";
import type { FilesSpaceStorage } from "./files-space-storage.js";

/** A Files space's storage and root folder, as its record keeps them. */
export interface StoragePlace {
  readonly filesSpaceId: string;
  readonly settings: StorageSettings;
  /** A local-disk Files space's named folder, null for the default; an S3 key prefix; a share path. */
  readonly rootFolder: string | null;
}

/** A storage's credentials by field, which only its adapter reads. */
export type StorageCredentials = Readonly<Partial<Record<CredentialField, string>>>;

/**
 * The storage adapters by kind: where a place is, for the rule that judges it
 * (`storagePlaceProblems`), and its storage opened on its root folder. A kind not offered yet is
 * refused (`FilesSpaceRefused`).
 */
export abstract class StorageAdapters {
  /**
   * Where the place is, a local folder resolved through its symbolic links; refused
   * (`FilesSpaceRefused`) when it can't be found, such as a named folder that isn't there.
   */
  abstract locate(place: StoragePlace): Promise<StorageIdentity>;

  /**
   * Makes a new place's root folder where its kind makes one, the local disk's default folder, as
   * its Files space is added; a `StorageFailure` when it can't.
   */
  abstract makeRoot(place: StoragePlace): Promise<void>;

  /**
   * The place's storage, opened on its root folder, which it never makes: one gone, a default
   * local folder too, fails as unreachable.
   */
  abstract open(place: StoragePlace, credentials: StorageCredentials): Promise<FilesSpaceStorage>;

  /** A folder of this computer resolved through its symbolic links; as given when it isn't there. */
  abstract resolveLocalFolder(folder: string): Promise<string>;
}
