import type { FilesSpace } from "../domain/files-space.js";
import type { CredentialShown } from "../domain/credential-mask.js";
import type { CredentialPlace } from "../domain/files-space-records.js";
import type { StorageCredentials } from "../domain/storage-credential.js";

/**
 * A change to a Files space: the Files space as it becomes, with what else the change carries
 * (its event); undefined when nothing would change.
 */
export type FilesSpaceRecordChange<Result extends { readonly filesSpace: FilesSpace }> = (
  filesSpace: FilesSpace,
) => Result | undefined;

/**
 * The Files spaces and their storage credentials (spec §2.17, "Storage credentials"), read back as
 * `StorageCredential`s, which only the storage factory reveals. A Files space's `credentialsSet`
 * is read from its `current` credentials; saving the record never changes them.
 */
export abstract class FilesSpaceRepository {
  /** Adds a new Files space with its storage's credentials, in one transaction. */
  abstract add(filesSpace: FilesSpace, credentials: StorageCredentials): Promise<void>;

  abstract get(id: string): Promise<FilesSpace | undefined>;

  /** Every Files space, by name. */
  abstract list(): Promise<readonly FilesSpace[]>;

  /**
   * Applies `change` to the Files space as it is now, holding it so two changes never lose one;
   * answers what the change answered, or undefined when there is none or nothing changed.
   */
  abstract update<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
  ): Promise<Result | undefined>;

  /**
   * Forgets a Files space: its record and every row of its own (the index, the bin, unfinished
   * uploads, its History, its credentials, its copies and the Project spaces set in it), in one
   * transaction. Its files stay in the storage. Answers the Projects whose Project space it unset.
   */
  abstract remove(id: string): Promise<readonly string[]>;

  /**
   * Applies `change` as `update` does and sets the credentials given for its `current` place, a
   * field left out keeping the value set, in one transaction.
   */
  abstract updateWithCredentials<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
    credentials: StorageCredentials,
  ): Promise<Result | undefined>;

  /**
   * Applies `change` as `update` does and sets the `current` credentials to exactly those given,
   * as its storage's place changes, in one transaction.
   */
  abstract updateReplacingCredentials<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
    credentials: StorageCredentials,
  ): Promise<Result | undefined>;

  /** The credentials of one place of a Files space, by field; none set answers `{}`. */
  abstract credentials(id: string, place: CredentialPlace): Promise<StorageCredentials>;

  /** Sets the credentials given; a field left out keeps the value set. */
  abstract storeCredentials(
    id: string,
    place: CredentialPlace,
    credentials: StorageCredentials,
  ): Promise<void>;

  /**
   * Every credential kept, of every place, with its Files space's name now, for the
   * `CredentialMask` of what The Office shows.
   */
  abstract everyCredential(): Promise<readonly CredentialShown[]>;
}
