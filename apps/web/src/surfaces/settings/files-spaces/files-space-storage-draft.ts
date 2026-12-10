import type {
  FilesSpace,
  FilesSpaceStorage,
  FilesSpaceStorageChange,
  FilesSpaceStorageKind,
  NewFilesSpace,
} from "@the-office/contracts";

// Settings › Files spaces' Storage card as a draft (spec screens/settings.md, "Files spaces"):
// every kind's fields at once, so switching the kind and back keeps what was typed. A credential is
// only what the user typed: undefined keeps the one set (spec §2.17, "Storage credentials").

/** Where a local-disk Files space keeps its files: its default folder, or one the user names. */
export type LocalFolderChoice = "default" | "named";

export interface FilesSpaceDraft {
  readonly name: string;
  readonly kind: FilesSpaceStorageKind;
  readonly localFolder: LocalFolderChoice;
  readonly folder: string;
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  readonly pathStyle: boolean;
  readonly accessKeyId: string;
  readonly secretAccessKey: string | undefined;
  readonly server: string;
  readonly share: string;
  readonly domain: string;
  readonly userName: string;
  readonly password: string | undefined;
  /** S3's key prefix or SMB's path in the share; empty for the whole bucket or share. */
  readonly rootFolder: string;
}

export const STORAGE_KIND_WORDS: Readonly<Record<FilesSpaceStorageKind, string>> = {
  "local-disk": "Local disk",
  "s3-compatible": "S3-compatible",
  smb: "SMB",
};

export const NEW_FILES_SPACE_DRAFT: FilesSpaceDraft = {
  name: "",
  kind: "local-disk",
  localFolder: "default",
  folder: "",
  endpoint: "",
  region: "",
  bucket: "",
  pathStyle: false,
  accessKeyId: "",
  secretAccessKey: undefined,
  server: "",
  share: "",
  domain: "",
  userName: "",
  password: undefined,
  rootFolder: "",
};

/** The draft of a saved Files space: its storage's fields, its credentials untyped. */
export function draftOf(filesSpace: FilesSpace): FilesSpaceDraft {
  const { name, storage } = filesSpace;
  const draft = { ...NEW_FILES_SPACE_DRAFT, name, kind: storage.kind };
  switch (storage.kind) {
    case "local-disk":
      return storage.folder === null
        ? draft
        : { ...draft, localFolder: "named", folder: storage.folder };
    case "s3-compatible":
      return {
        ...draft,
        endpoint: storage.endpoint ?? "",
        region: storage.region,
        bucket: storage.bucket,
        pathStyle: storage.pathStyle,
        accessKeyId: storage.accessKeyId,
        rootFolder: storage.rootFolder,
      };
    case "smb":
      return {
        ...draft,
        server: storage.server,
        share: storage.share,
        domain: storage.domain,
        userName: storage.userName,
        rootFolder: storage.rootFolder,
      };
  }
}

/** The storage the draft names, credentials aside. */
export function storageOf(draft: FilesSpaceDraft): FilesSpaceStorage {
  switch (draft.kind) {
    case "local-disk":
      return {
        kind: "local-disk",
        folder: draft.localFolder === "named" ? draft.folder.trim() : null,
      };
    case "s3-compatible":
      return {
        kind: "s3-compatible",
        endpoint: draft.endpoint.trim() === "" ? null : draft.endpoint.trim(),
        region: draft.region.trim(),
        bucket: draft.bucket.trim(),
        pathStyle: draft.pathStyle,
        accessKeyId: draft.accessKeyId.trim(),
        rootFolder: draft.rootFolder.trim(),
      };
    case "smb":
      return {
        kind: "smb",
        server: draft.server.trim(),
        share: draft.share.trim(),
        domain: draft.domain.trim(),
        userName: draft.userName.trim(),
        rootFolder: draft.rootFolder.trim(),
      };
  }
}

/**
 * Whether the saved Files space keeps a credential for the draft's kind; another kind of storage
 * keeps none of the old one's, so its credential must be typed.
 */
export function credentialSet(draft: FilesSpaceDraft, saved: FilesSpace | undefined): boolean {
  if (saved === undefined || saved.storage.kind !== draft.kind) return false;
  if (draft.kind === "s3-compatible") return saved.credentials.secretAccessKey?.set === true;
  if (draft.kind === "smb") return saved.credentials.password?.set === true;
  return false;
}

/** The credential the draft's kind has, as typed; undefined keeps the one set. */
function typedCredential(draft: FilesSpaceDraft): string | undefined {
  const typed =
    draft.kind === "s3-compatible"
      ? draft.secretAccessKey
      : draft.kind === "smb"
        ? draft.password
        : undefined;
  return typed === "" ? undefined : typed;
}

/** What holds Save, each reason in words; none when the draft can be sent. */
export function draftProblems(draft: FilesSpaceDraft, saved: FilesSpace | undefined): string[] {
  const problems: string[] = [];
  if (draft.name.trim() === "") problems.push("A Files space needs a name.");
  const needs = (value: string, words: string): void => {
    if (value.trim() === "") problems.push(words);
  };
  switch (draft.kind) {
    case "local-disk":
      if (draft.localFolder === "named") needs(draft.folder, "Name the folder on this computer.");
      break;
    case "s3-compatible":
      needs(draft.bucket, "Give the bucket.");
      needs(draft.accessKeyId, "Give the access key id.");
      if (!credentialSet(draft, saved))
        needs(draft.secretAccessKey ?? "", "Give the secret access key.");
      break;
    case "smb":
      needs(draft.server, "Give the server.");
      needs(draft.share, "Give the share.");
      needs(draft.userName, "Give the user name.");
      if (!credentialSet(draft, saved)) needs(draft.password ?? "", "Give the password.");
      break;
  }
  return problems;
}

/** POST /files-spaces' body from the draft, its credential included. */
export function newFilesSpaceOf(draft: FilesSpaceDraft): NewFilesSpace {
  const storage = storageOf(draft);
  const credential = typedCredential(draft) ?? "";
  return {
    name: draft.name.trim(),
    storage:
      storage.kind === "s3-compatible"
        ? { ...storage, secretAccessKey: credential }
        : storage.kind === "smb"
          ? { ...storage, password: credential }
          : storage,
  };
}

/** PUT /files-spaces/:id/storage's body, without `files`: a credential left empty is left out. */
export function storageChangeOf(draft: FilesSpaceDraft): FilesSpaceStorageChange {
  const storage = storageOf(draft);
  const credential = typedCredential(draft);
  if (credential === undefined) return { storage };
  if (storage.kind === "s3-compatible") {
    return { storage: { ...storage, secretAccessKey: credential } };
  }
  if (storage.kind === "smb") return { storage: { ...storage, password: credential } };
  return { storage };
}

/**
 * How the draft changes the saved storage: not at all, its sign-in alone (its sign-in settings or
 * credential), or its place or root folder, which asks what happens to the files. Mirrors the
 * service's `changesPlace`: every setting but the sign-in ones names the place.
 */
export type StorageChangeKind = "none" | "sign-in" | "place";

const SIGN_IN_SETTINGS: readonly string[] = ["accessKeyId", "userName", "domain"];

export function storageChangeKindOf(draft: FilesSpaceDraft, saved: FilesSpace): StorageChangeKind {
  const drafted = storageOf(draft);
  if (placeOf(drafted) !== placeOf(saved.storage)) return "place";
  const signInChanged = SIGN_IN_SETTINGS.some(
    (key) => valueAt(drafted, key) !== valueAt(saved.storage, key),
  );
  return signInChanged || typedCredential(draft) !== undefined ? "sign-in" : "none";
}

/** Whether the draft's name differs from the saved one. */
export function nameChanged(draft: FilesSpaceDraft, saved: FilesSpace): boolean {
  return draft.name.trim() !== saved.name;
}

/** Whether Save has anything to send. */
export function draftChanged(draft: FilesSpaceDraft, saved: FilesSpace): boolean {
  return nameChanged(draft, saved) || storageChangeKindOf(draft, saved) !== "none";
}

function placeOf(storage: FilesSpaceStorage): string {
  return JSON.stringify(
    Object.entries(storage)
      .filter(([key]) => !SIGN_IN_SETTINGS.includes(key))
      .toSorted(([one], [other]) => one.localeCompare(other)),
  );
}

function valueAt(storage: FilesSpaceStorage, key: string): unknown {
  return Object.entries(storage).find(([at]) => at === key)?.[1];
}

/** The root folder a row shows: a local disk's folder, or its default; a prefix or path, or "/". */
export function rootFolderWords(filesSpace: Pick<FilesSpace, "id" | "storage">): string {
  const { storage } = filesSpace;
  if (storage.kind === "local-disk") return storage.folder ?? `files/${filesSpace.id}/`;
  return storage.rootFolder === "" ? "/" : storage.rootFolder;
}
