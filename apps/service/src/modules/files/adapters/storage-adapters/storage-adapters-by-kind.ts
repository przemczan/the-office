import { createHash } from "node:crypto";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { ExternalCalls } from "../../../../platform/external-calls/external-calls.js";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import type {
  CredentialField,
  StorageKind,
  StorageSettings,
} from "../../domain/files-space-records.js";
import type { StorageCredentials } from "../../domain/storage-credential.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import {
  s3StorageIdentity,
  smbStorageIdentity,
  type StorageIdentity,
} from "../../domain/storage-place.js";
import type { FilesSpaceStorage } from "../../ports/files-space-storage.js";
import { StorageAdapters, type StoragePlace } from "../../ports/storage-adapters.js";
import { LocalDiskFolders } from "../local-disk/local-disk-folders.js";
import { LocalDiskStorage } from "../local-disk/local-disk-storage.js";
import { S3Storage, type S3StorageOptions } from "../s3/s3-storage.js";
import { SmbStorage, type SmbStorageOptions } from "../smb/smb-storage.js";

/** A storage that holds a connection, let go of by `destroy`. */
export type ConnectedStorage = FilesSpaceStorage & { destroy(): void };

/** A storage opened: one that holds a connection is kept per Files space and closed by `close`. */
interface OpenedStorage {
  readonly storage: FilesSpaceStorage;
  readonly close?: () => void;
}

/**
 * One kind of storage's adapter: where a place of its kind is, its root folder made as its Files
 * space is added, and its storage opened there with its credentials revealed.
 */
export interface StorageOpener {
  locate(place: StoragePlace): Promise<StorageIdentity>;
  makeRoot(place: StoragePlace): Promise<void>;
  open(place: StoragePlace, credentials: StorageCredentials): Promise<OpenedStorage>;
}

/** Makes the storages that hold a connection: S3-compatible and SMB. Tests give their own. */
@Injectable()
export class ConnectedStorageMakers {
  constructor(private readonly externalCalls: ExternalCalls) {}

  s3(options: S3StorageOptions): ConnectedStorage {
    return new S3Storage(options, this.externalCalls);
  }

  smb(options: SmbStorageOptions): ConnectedStorage {
    return new SmbStorage(options, this.externalCalls);
  }
}

/** The storage every local-disk Files space is on, as overlap is judged. */
export const LOCAL_DISK_STORAGE = "local-disk";

/** A Files space's connection kept, with what it was opened on. */
interface KeptConnection {
  /** The place and credentials it was opened with, hashed, so a change opens a new one. */
  readonly openedWith: string;
  readonly opened: Promise<OpenedStorage>;
}

/**
 * The storage factory (spec §2.17, "Storage" and "Storage credentials"): each kind's opener, the
 * only code that reveals a credential, handing it to its adapter. An S3-compatible or SMB storage
 * holds a connection, so one is kept per Files space until its place or credentials change, it is
 * closed, or the service stops.
 */
@Injectable()
export class StorageAdaptersByKind extends StorageAdapters implements OnModuleDestroy {
  private readonly localFolders: LocalDiskFolders;
  private readonly openers: Readonly<Record<StorageKind, StorageOpener>>;
  private readonly connections = new Map<string, KeptConnection>();

  constructor(officeData: OfficeDataDirectory, makers: ConnectedStorageMakers) {
    super();
    this.localFolders = new LocalDiskFolders(officeData);
    this.openers = {
      "local-disk": localDiskOpener(this.localFolders),
      "s3-compatible": s3Opener(makers),
      smb: smbOpener(makers),
    };
  }

  async locate(place: StoragePlace): Promise<StorageIdentity> {
    return this.openers[place.settings.kind].locate(place);
  }

  async makeRoot(place: StoragePlace): Promise<void> {
    return this.openers[place.settings.kind].makeRoot(place);
  }

  async open(place: StoragePlace, credentials: StorageCredentials): Promise<FilesSpaceStorage> {
    const openedWith = fingerprintOf(place, credentials);
    const kept = this.connections.get(place.filesSpaceId);
    if (kept?.openedWith === openedWith) return (await kept.opened).storage;
    if (kept !== undefined) this.close(place.filesSpaceId);
    // Kept before it resolves, so two calls at once share one connection.
    const opened = this.openers[place.settings.kind].open(place, credentials);
    this.connections.set(place.filesSpaceId, { openedWith, opened });
    try {
      const { storage, close } = await opened;
      if (close === undefined) this.forget(place.filesSpaceId, opened);
      return storage;
    } catch (error) {
      this.forget(place.filesSpaceId, opened);
      throw error;
    }
  }

  async withStorageApart<Result>(
    place: StoragePlace,
    credentials: StorageCredentials,
    work: (storage: FilesSpaceStorage) => Promise<Result>,
  ): Promise<Result> {
    const { storage, close } = await this.openers[place.settings.kind].open(place, credentials);
    try {
      return await work(storage);
    } finally {
      close?.();
    }
  }

  close(filesSpaceId: string): void {
    const kept = this.connections.get(filesSpaceId);
    if (kept === undefined) return;
    this.connections.delete(filesSpaceId);
    kept.opened.then(
      ({ close }) => close?.(),
      () => undefined,
    );
  }

  async resolveLocalFolder(folder: string): Promise<string> {
    return this.localFolders.resolved(folder);
  }

  onModuleDestroy(): void {
    for (const filesSpaceId of this.connections.keys()) this.close(filesSpaceId);
  }

  /** Forgets the Files space's opening unless a later one took its place. */
  private forget(filesSpaceId: string, opened: Promise<OpenedStorage>): void {
    if (this.connections.get(filesSpaceId)?.opened === opened)
      this.connections.delete(filesSpaceId);
  }
}

/** The place and its credentials, hashed: the same for the same storage opened the same way. */
function fingerprintOf(place: StoragePlace, credentials: StorageCredentials): string {
  // Sorted by key, as settings read back from jsonb keep their keys in another order.
  const settings = Object.entries(place.settings).toSorted(([one], [other]) =>
    one.localeCompare(other),
  );
  const hash = createHash("sha256").update(JSON.stringify([settings, place.rootFolder]));
  for (const field of ["secretAccessKey", "password"] satisfies CredentialField[]) {
    hash.update(`\0${field}\0${credentials[field]?.reveal() ?? ""}`);
  }
  return hash.digest("hex");
}

/** A credential the storage needs and has none set, which it would refuse. */
function credentialMissing(words: string): StorageFailure {
  return StorageFailure.credentialsRefused(`No ${words} is set.`);
}

/**
 * The local disk's opener: the default folder made as its Files space is added and never again, so
 * one gone (a data directory restored without it) shows Unreachable rather than empty; a named one
 * resolved. It holds no connection.
 */
function localDiskOpener(folders: LocalDiskFolders): StorageOpener {
  return {
    async locate(place) {
      const root =
        place.rootFolder === null
          ? await folders.locatedDefaultFolder(place.filesSpaceId)
          : await folders.locatedFolder(place.rootFolder);
      return { storage: LOCAL_DISK_STORAGE, root };
    },
    async makeRoot(place) {
      if (place.rootFolder === null) await folders.makeDefaultFolder(place.filesSpaceId);
    },
    async open(place) {
      const storage = new LocalDiskStorage(
        await folders.openedFolder(place.rootFolder ?? folders.defaultFolder(place.filesSpaceId)),
      );
      return { storage };
    },
  };
}

/** The S3-compatible opener: the root folder is a key prefix, which needs no making. */
function s3Opener(makers: ConnectedStorageMakers): StorageOpener {
  return {
    locate(place) {
      return Promise.resolve(
        s3StorageIdentity(settingsOf(place, "s3-compatible"), place.rootFolder),
      );
    },
    makeRoot() {
      return Promise.resolve();
    },
    open(place, credentials) {
      const settings = settingsOf(place, "s3-compatible");
      const secretAccessKey = credentials.secretAccessKey;
      if (secretAccessKey === undefined) {
        return Promise.reject(credentialMissing("secret access key"));
      }
      const storage = makers.s3({
        ...(settings.endpoint !== null && { endpoint: settings.endpoint }),
        region: settings.region,
        bucket: settings.bucket,
        forcePathStyle: settings.pathStyle,
        accessKeyId: settings.accessKeyId,
        secretAccessKey: secretAccessKey.reveal(),
        rootPrefix: place.rootFolder ?? "",
      });
      return Promise.resolve({ storage, close: () => storage.destroy() });
    },
  };
}

/** The SMB opener: the root folder is a path in the share, which it never makes. */
function smbOpener(makers: ConnectedStorageMakers): StorageOpener {
  return {
    locate(place) {
      return Promise.resolve(smbStorageIdentity(settingsOf(place, "smb"), place.rootFolder));
    },
    makeRoot() {
      return Promise.resolve();
    },
    open(place, credentials) {
      const settings = settingsOf(place, "smb");
      const password = credentials.password;
      if (password === undefined) return Promise.reject(credentialMissing("password"));
      const storage = makers.smb({
        server: settings.server,
        share: settings.share,
        domain: settings.domain,
        userName: settings.userName,
        password: password.reveal(),
        rootPath: place.rootFolder ?? "",
      });
      return Promise.resolve({ storage, close: () => storage.destroy() });
    },
  };
}

/** The place's settings, of the kind its opener was chosen by. */
function settingsOf<Kind extends StorageKind>(
  place: StoragePlace,
  kind: Kind,
): Extract<StorageSettings, { kind: Kind }> {
  if (place.settings.kind !== kind) {
    throw new Error(`A ${place.settings.kind} place reached the ${kind} opener.`);
  }
  return place.settings as Extract<StorageSettings, { kind: Kind }>;
}
