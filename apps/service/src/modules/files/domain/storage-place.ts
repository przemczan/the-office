import type { StorageKind } from "./files-space-records.js";
import { nameKey, pathKey } from "./names.js";

// Where a Files space's files are, and the one rule that judges a place as a Files space is added
// or its storage changes (spec §2.17, "Storage" and "Local disk").

/**
 * Where a root folder is, as overlap is judged: `storage` names one storage (the local disk, an
 * endpoint and bucket, an SMB server and share), the same text for the same storage; `root` is the
 * root folder in it, `/`-separated, with no trailing `/` (the local disk's resolved through its
 * symbolic links; empty for a whole bucket or share). Each adapter makes its own.
 */
export interface StorageIdentity {
  readonly storage: string;
  readonly root: string;
}

/**
 * An S3-compatible place: the storage is the endpoint (lower-cased, without a trailing `/`; `aws`
 * for AWS S3) and the bucket, and the root is the key prefix without its outer `/`s, so the same
 * prefix written two ways is one place.
 */
export function s3StorageIdentity(
  { endpoint, bucket }: { readonly endpoint: string | null; readonly bucket: string },
  rootPrefix: string | null,
): StorageIdentity {
  const provider = endpoint === null ? "aws" : endpoint.trim().toLowerCase().replace(/\/+$/, "");
  return {
    storage: `s3:${provider}/${bucket}`,
    root: (rootPrefix ?? "").replace(/^\/+|\/+$/g, ""),
  };
}

/** SMB's port when the server names none. */
const SMB_DEFAULT_PORT = 445;

/**
 * An SMB place: the storage is the server (lower-cased, its port given only when not 445) and the
 * share, and the root is the path in the share with `/` between names and no outer `/`s. SMB
 * compares names without case, so the share and the root are keyed as the name rule keys names
 * (`nameKey`): two spellings of one folder are one place.
 */
export function smbStorageIdentity(
  { server, share }: { readonly server: string; readonly share: string },
  rootPath: string | null,
): StorageIdentity {
  const [host = "", port] = server
    .trim()
    .toLowerCase()
    .split(/:(?=\d+$)/u);
  const address =
    port === undefined || Number(port) === SMB_DEFAULT_PORT ? host : `${host}:${port}`;
  const root = (rootPath ?? "")
    .replaceAll("\\", "/")
    .split("/")
    .filter((name) => name !== "");
  return {
    storage: `smb:${address}/${nameKey(share.trim())}`,
    root: pathKey(root.join("/")),
  };
}

/** Another Files space's place, named for its refusal. */
export interface PlaceTaken {
  readonly filesSpaceName: string;
  readonly identity: StorageIdentity;
}

/** A place to judge: its kind, the root folder as the user named it, and where it resolved to. */
export interface PlaceToJudge {
  readonly kind: StorageKind;
  /** A local-disk Files space's named folder as given; null for the default. */
  readonly namedFolder: string | null;
  readonly identity: StorageIdentity;
}

/** What a place is judged against: the other Files spaces and the computer's own folders. */
export interface PlaceSurroundings {
  readonly others: readonly PlaceTaken[];
  /** The Office data directory, resolved through its symbolic links. */
  readonly officeDataDirectory: string;
  /** Each Project's folder, resolved through its symbolic links. */
  readonly projectFolders: readonly { readonly name: string; readonly folder: string }[];
  /** The folders kept from every Agent, a final check's data folder, resolved as well. */
  readonly secretFolders: readonly string[];
  /** Whether this service is a test instance of The Office (`OFFICE_TEST_INSTANCE`). */
  readonly inTestInstance: boolean;
}

/**
 * Every reason a place can't be a Files space's, in Settings' words: overlapping another Files
 * space's root folder on the same storage, and the local-disk folder rules. Adding a Files space and
 * changing its storage both judge by this rule.
 */
export function storagePlaceProblems(place: PlaceToJudge, around: PlaceSurroundings): string[] {
  return [
    ...(place.kind === "local-disk" ? localFolderProblems(place, around) : []),
    ...overlapProblems(place.identity, around.others),
  ];
}

/** A root folder that is another's, or inside or above it, on the same storage. */
export function overlapProblems(
  identity: StorageIdentity,
  others: readonly PlaceTaken[],
): string[] {
  return others
    .filter(({ identity: other }) => overlaps(identity, other))
    .map(
      ({ filesSpaceName }) =>
        `The root folder overlaps ${filesSpaceName}'s: two Files spaces' root folders are never the same folder, nor one inside the other.`,
    );
}

/** Whether two places are the same folder, or one is inside the other, on one storage. */
export function overlaps(one: StorageIdentity, other: StorageIdentity): boolean {
  return (
    one.storage === other.storage &&
    (isWithin(one.root, other.root) || isWithin(other.root, one.root))
  );
}

/**
 * The local disk's rules: an absolute folder, not inside the Office data directory other than
 * under its `files/`, not inside a Project's folder or a final check's data folder, and holding none
 * of them; in a test instance of The Office, inside its own data directory too (spec §2.17, "Test
 * instances").
 */
function localFolderProblems(place: PlaceToJudge, around: PlaceSurroundings): string[] {
  if (place.namedFolder === null) return [];
  if (!place.namedFolder.startsWith("/")) {
    return [`The folder is named from the computer's root, starting with "/".`];
  }
  const folder = place.identity.root;
  const dataDirectory = around.officeDataDirectory;
  const problems: string[] = [];
  if (around.inTestInstance && !isWithin(folder, dataDirectory)) {
    problems.push(
      "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't save a local-disk Files space outside its own data directory.",
    );
  }
  // `files/` itself would hold every default folder, so only a folder below it passes.
  if (isWithin(folder, dataDirectory) && !folder.startsWith(`${dataDirectory}/files/`)) {
    problems.push(
      "The folder is inside the Office data directory, which holds The Office's own files; only its files/ folder holds Files spaces.",
    );
  }
  if (isWithin(dataDirectory, folder)) {
    problems.push("The folder holds the Office data directory.");
  }
  for (const { name, folder: projectFolder } of around.projectFolders) {
    if (isWithin(folder, projectFolder)) {
      problems.push(`The folder is inside ${name}'s folder.`);
    } else if (isWithin(projectFolder, folder)) {
      problems.push(`The folder holds ${name}'s folder.`);
    }
  }
  if (around.secretFolders.some((secret) => isWithin(folder, secret) || isWithin(secret, folder))) {
    problems.push(
      "The folder is inside or holds the data folder of an Experiment's final check, which no Agent may read.",
    );
  }
  return problems;
}

/** Whether `inner` is `outer` or below it, by whole names: `/a/bc` isn't within `/a/b`. */
function isWithin(inner: string, outer: string): boolean {
  if (outer === "" || outer === "/") return true;
  return inner === outer || inner.startsWith(`${outer}/`);
}
