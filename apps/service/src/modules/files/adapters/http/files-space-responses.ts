import type {
  FilesSpace as FilesSpaceResponse,
  FilesSpaceCredentials,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  FilesSpaceStorage,
  NewFilesSpace,
} from "@the-office/contracts";
import type { NewFilesSpaceGiven } from "../../application/files-spaces.js";
import type { FolderPage } from "../../application/files-space-index.js";
import type { FilesSpace } from "../../domain/files-space.js";
import type { CredentialField, StorageKind } from "../../domain/files-space-records.js";
import type { ListedEntry } from "../../domain/files-space-entry.js";

/** The credentials each kind of storage has. */
const CREDENTIAL_FIELDS: Readonly<Record<StorageKind, readonly CredentialField[]>> = {
  "local-disk": [],
  "s3-compatible": ["secretAccessKey"],
  smb: ["password"],
};

/**
 * A Files space as the API answers it: its storage with its root folder, each credential its kind
 * has as set or not set, never its value. Project spaces and a copy come with their own Tasks.
 */
export function toFilesSpaceResponse(filesSpace: FilesSpace): FilesSpaceResponse {
  const credentials: FilesSpaceCredentials = {};
  for (const field of CREDENTIAL_FIELDS[filesSpace.settings.kind]) {
    credentials[field] = { set: filesSpace.credentialsSet.includes(field) };
  }
  return {
    id: filesSpace.id,
    name: filesSpace.name,
    storage: storageOf(filesSpace),
    credentials,
    unreachable:
      filesSpace.unreachable === null
        ? null
        : {
            error: filesSpace.unreachable.error,
            since: filesSpace.unreachable.since.toISOString(),
          },
    lastAnsweredAt: filesSpace.lastAnsweredAt?.toISOString() ?? null,
    copy: null,
    projectSpaces: [],
    addedAt: filesSpace.addedAt.toISOString(),
  };
}

function storageOf({ settings, rootFolder }: FilesSpace): FilesSpaceStorage {
  switch (settings.kind) {
    case "local-disk":
      return { kind: "local-disk", folder: rootFolder };
    case "s3-compatible":
      return { ...settings, rootFolder: rootFolder ?? "" };
    case "smb":
      return { ...settings, rootFolder: rootFolder ?? "" };
  }
}

export function toEntryResponse(entry: ListedEntry): FilesSpaceEntry {
  return {
    id: entry.id,
    filesSpaceId: entry.filesSpaceId,
    name: entry.name,
    path: entry.path,
    kind: entry.kind,
    size: entry.size,
    modifiedAt: entry.modifiedAt?.toISOString() ?? null,
    changeTag: entry.changeTag,
    mediaType: entry.mediaType,
    text: entry.text,
    nameProblems: [...entry.nameProblems],
    itemCount: entry.itemCount,
  };
}

export function toFolderPageResponse(page: FolderPage): FilesSpaceFolderPage {
  return {
    folder: toEntryResponse(page.folder),
    ancestors: page.ancestors.map(toEntryResponse),
    entries: page.entries.map(toEntryResponse),
    next: page.next,
  };
}

/**
 * What the user gave to add a Files space, as Files keeps it: the storage's plain settings, its
 * root folder (a local disk's named folder) and its credentials apart.
 */
export function toNewFilesSpaceGiven({ name, storage }: NewFilesSpace): NewFilesSpaceGiven {
  switch (storage.kind) {
    case "local-disk":
      return {
        name,
        settings: { kind: "local-disk" },
        rootFolder: storage.folder,
        credentials: {},
      };
    case "s3-compatible": {
      const { rootFolder, secretAccessKey, ...settings } = storage;
      return { name, settings, rootFolder, credentials: { secretAccessKey } };
    }
    case "smb": {
      const { rootFolder, password, ...settings } = storage;
      return { name, settings, rootFolder, credentials: { password } };
    }
  }
}
