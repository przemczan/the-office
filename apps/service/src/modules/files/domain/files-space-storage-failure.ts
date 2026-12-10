import { StorageFailure } from "./storage-failure.js";

/**
 * A storage call of a Files space failed (spec §2.17, "Connection check"): every read and write
 * fails naming the Files space, an Agent's Office tool calls too. It keeps the failure's kind and
 * the storage's own message; its message names the Files space first.
 */
export class FilesSpaceStorageFailure extends StorageFailure {
  constructor(
    readonly filesSpaceId: string,
    readonly filesSpaceName: string,
    failure: StorageFailure,
  ) {
    super(failure.kind, failure.storageMessage, failure.credentialsRefused);
    this.name = "FilesSpaceStorageFailure";
    this.message = `${filesSpaceName}: ${failure.storageMessage}`;
  }
}
