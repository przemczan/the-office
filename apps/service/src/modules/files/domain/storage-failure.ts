/**
 * How a storage call failed (spec §2.17, "The storage port"): every adapter answers each failure
 * as one of these, keeping the storage's own message, its credentials hidden.
 */
export type StorageFailureKind =
  "not-found" | "already-there" | "not-allowed" | "unreachable" | "full" | "refused-by-the-storage";

/** A storage call's failure: its kind and the storage's own message. */
export class StorageFailure extends Error {
  constructor(
    readonly kind: StorageFailureKind,
    /** The storage's own message, its credentials hidden. */
    readonly storageMessage: string,
    /**
     * A not allowed failure that refuses the Files space's credentials themselves, rather than one
     * file or folder (a lock, a file's own permissions).
     */
    readonly credentialsRefused = false,
  ) {
    super(storageMessage);
    this.name = "StorageFailure";
  }

  /** The storage refused the Files space's credentials: a not allowed failure that marks it. */
  static credentialsRefused(storageMessage: string): StorageFailure {
    return new StorageFailure("not-allowed", storageMessage, true);
  }

  /**
   * Whether it marks its Files space Unreachable (spec §2.17, "Connection check"): the storage
   * can't be reached, or refuses its credentials; a refusal of one file or folder leaves it as is.
   */
  get marksUnreachable(): boolean {
    return this.kind === "unreachable" || this.credentialsRefused;
  }
}
