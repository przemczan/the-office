import { Injectable } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import type { StorageKind } from "../../domain/files-space-records.js";
import { FilesSpaceRefused } from "../../domain/files-space-refused.js";
import type { StorageIdentity } from "../../domain/storage-place.js";
import type { FilesSpaceStorage } from "../../ports/files-space-storage.js";
import {
  StorageAdapters,
  type StorageCredentials,
  type StoragePlace,
} from "../../ports/storage-adapters.js";
import { LocalDiskFolders } from "../local-disk/local-disk-folders.js";
import { LocalDiskStorage } from "../local-disk/local-disk-storage.js";

/**
 * One kind of storage's adapter: where a place of its kind is, its root folder made as its Files
 * space is added, and its storage opened there.
 */
export interface StorageOpener {
  locate(place: StoragePlace): Promise<StorageIdentity>;
  makeRoot(place: StoragePlace): Promise<void>;
  open(place: StoragePlace, credentials: StorageCredentials): Promise<FilesSpaceStorage>;
}

/** The storage every local-disk Files space is on, as overlap is judged. */
export const LOCAL_DISK_STORAGE = "local-disk";

/** What each kind not offered yet is called in its refusal. */
const KIND_NAMES: Readonly<Record<StorageKind, string>> = {
  "local-disk": "Local disk",
  "s3-compatible": "S3-compatible",
  smb: "SMB",
};

/**
 * The storage adapters by kind (spec §2.17, "Storage"): each kind's opener, the local disk's alone
 * so far; a kind with no opener is refused as not offered yet. A later kind adds its opener to the
 * map.
 */
@Injectable()
export class StorageAdaptersByKind extends StorageAdapters {
  private readonly localFolders: LocalDiskFolders;
  private readonly openers: Readonly<Partial<Record<StorageKind, StorageOpener>>>;

  constructor(officeData: OfficeDataDirectory) {
    super();
    this.localFolders = new LocalDiskFolders(officeData);
    this.openers = { "local-disk": localDiskOpener(this.localFolders) };
  }

  async locate(place: StoragePlace): Promise<StorageIdentity> {
    return this.openerOf(place).locate(place);
  }

  async makeRoot(place: StoragePlace): Promise<void> {
    return this.openerOf(place).makeRoot(place);
  }

  async open(place: StoragePlace, credentials: StorageCredentials): Promise<FilesSpaceStorage> {
    return this.openerOf(place).open(place, credentials);
  }

  async resolveLocalFolder(folder: string): Promise<string> {
    return this.localFolders.resolved(folder);
  }

  private openerOf(place: StoragePlace): StorageOpener {
    const opener = this.openers[place.settings.kind];
    if (!opener) {
      throw new FilesSpaceRefused([
        `${KIND_NAMES[place.settings.kind]} Files spaces aren't offered yet.`,
      ]);
    }
    return opener;
  }
}

/**
 * The local disk's opener: the default folder made as its Files space is added and never again, so
 * one gone (a data directory restored without it) shows Unreachable rather than empty; a named one
 * resolved.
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
      return new LocalDiskStorage(
        await folders.openedFolder(place.rootFolder ?? folders.defaultFolder(place.filesSpaceId)),
      );
    },
  };
}
