import type {
  FilesSpace as FilesSpaceResponse,
  FilesSpaceAskedBy,
  FilesSpaceCredentials,
  FilesSpaceEntry,
  FilesSpaceFolderPage,
  FilesSpaceStorage,
  FilesSpaceStorageChange,
  NewFilesSpace,
} from "@the-office/contracts";
import type { NewFilesSpaceGiven, SignInChangeGiven } from "../../application/files-spaces.js";
import type { FolderPage } from "../../application/files-space-index.js";
import type { FilesSpace } from "../../domain/files-space.js";
import type { AskedBy, CredentialField, StorageKind } from "../../domain/files-space-records.js";
import type { ListedEntry } from "../../domain/files-space-entry.js";
import { StorageCredential, type StorageCredentials } from "../../domain/storage-credential.js";
import type { NamedProjectSpace } from "../../domain/project-space.js";

/** The credentials each kind of storage has. */
const CREDENTIAL_FIELDS: Readonly<Record<StorageKind, readonly CredentialField[]>> = {
  "local-disk": [],
  "s3-compatible": ["secretAccessKey"],
  smb: ["password"],
};

/**
 * A Files space as the API answers it: its storage with its root folder, each credential its kind
 * has as set or not set, never its value, and the Project spaces set in it. A copy comes with its
 * own Task.
 */
export function toFilesSpaceResponse(
  filesSpace: FilesSpace,
  projectSpaces: readonly NamedProjectSpace[],
): FilesSpaceResponse {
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
    projectSpaces: projectSpaces.map(({ projectId, projectName, folderId }) => ({
      projectId,
      projectName,
      folderId,
    })),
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

/**
 * The work an Agent's change was made for. Files reaches no Task's, Initiative's or chat's title,
 * so the title is the kind of work until the composition root binds one; the web links it by id.
 */
export function askedByResponse(askedBy: AskedBy): FilesSpaceAskedBy {
  const kindWords = { task: "Task", initiative: "Initiative", chat: "chat" } as const;
  return { kind: askedBy.kind, id: askedBy.id, title: kindWords[askedBy.kind] };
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
      return { name, settings, rootFolder, credentials: credentialsOf({ secretAccessKey }) };
    }
    case "smb": {
      const { rootFolder, password, ...settings } = storage;
      return { name, settings, rootFolder, credentials: credentialsOf({ password }) };
    }
  }
}

/**
 * What the user gave to change a Files space's sign-in, as Files keeps it: the storage's plain
 * settings, its root folder and the credentials to set apart.
 */
export function toSignInChangeGiven({ storage }: FilesSpaceStorageChange): SignInChangeGiven {
  switch (storage.kind) {
    case "local-disk":
      return { settings: { kind: "local-disk" }, rootFolder: storage.folder, credentials: {} };
    case "s3-compatible": {
      const { rootFolder, secretAccessKey, ...settings } = storage;
      return { settings, rootFolder, credentials: credentialsOf({ secretAccessKey }) };
    }
    case "smb": {
      const { rootFolder, password, ...settings } = storage;
      return { settings, rootFolder, credentials: credentialsOf({ password }) };
    }
  }
}

/** The credentials given as Files keeps them; one given empty or left out is none, keeping its value. */
export function credentialsOf(
  given: Readonly<Partial<Record<CredentialField, string | undefined>>>,
): StorageCredentials {
  const credentials: Partial<Record<CredentialField, StorageCredential>> = {};
  for (const [field, value] of Object.entries(given) as [CredentialField, string | undefined][]) {
    const credential = StorageCredential.of(value ?? "");
    if (credential !== undefined) credentials[field] = credential;
  }
  return credentials;
}
