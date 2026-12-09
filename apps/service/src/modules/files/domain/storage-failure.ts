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
  ) {
    super(storageMessage);
    this.name = "StorageFailure";
  }

  /**
   * Whether it marks its Files space Unreachable (spec §2.17, "Connection check"): the storage
   * can't be reached, or refuses its credentials.
   */
  get marksUnreachable(): boolean {
    return this.kind === "unreachable" || this.kind === "not-allowed";
  }
}
