import { externalCallsForTests } from "../../../../platform/external-calls/external-calls.fixtures.js";
import { FilesSpaceStorageForTests } from "../../ports/files-ports.fixtures.js";
import type { S3StorageOptions } from "../s3/s3-storage.js";
import type { SmbStorageOptions } from "../smb/smb-storage.js";
import { ConnectedStorageMakers, type ConnectedStorage } from "./storage-adapters-by-kind.js";

/** A storage in memory that holds a pretend connection, let go of by `destroy`. */
export class ConnectedStorageForTests extends FilesSpaceStorageForTests {
  destroyed = false;

  destroy(): void {
    this.destroyed = true;
  }
}

/**
 * S3-compatible and SMB storages in memory: each one made is kept with the options it was given,
 * revealed credentials among them; `prepare` sets each up as it is made, such as one failing.
 */
export class ConnectedStorageMakersForTests extends ConnectedStorageMakers {
  constructor() {
    super(externalCallsForTests());
  }

  readonly made: {
    readonly kind: "s3-compatible" | "smb";
    readonly options: S3StorageOptions | SmbStorageOptions;
    readonly storage: ConnectedStorageForTests;
  }[] = [];
  /** Prepares each storage made, before it is handed out. */
  prepare: (storage: ConnectedStorageForTests) => void = () => undefined;

  override s3(options: S3StorageOptions): ConnectedStorage {
    return this.make("s3-compatible", options);
  }

  override smb(options: SmbStorageOptions): ConnectedStorage {
    return this.make("smb", options);
  }

  private make(
    kind: "s3-compatible" | "smb",
    options: S3StorageOptions | SmbStorageOptions,
  ): ConnectedStorageForTests {
    const storage = new ConnectedStorageForTests();
    this.prepare(storage);
    this.made.push({ kind, options, storage });
    return storage;
  }
}
