import {
  FilesSpaceAdded,
  FilesSpaceBecameUnreachable,
  FilesSpaceReachableAgain,
  FilesSpaceRemoved,
  FilesSpaceSignInChanged,
  type MadeBy,
} from "./files-space-events.js";
import type { CredentialField, StorageSettings } from "./files-space-records.js";

/** Unreachable (spec §2.17, "Connection check"): the storage's error and when it happened. */
export interface Unreachable {
  readonly error: string;
  readonly since: Date;
}

/** A Files space (spec §2.17, "Files space"): a storage with a root folder chosen in it. */
export interface FilesSpace {
  readonly id: string;
  readonly name: string;
  readonly settings: StorageSettings;
  /** A local-disk Files space's named folder, null for the default; an S3 key prefix; a share path. */
  readonly rootFolder: string | null;
  /** The credentials its storage has set, by field; never their values. */
  readonly credentialsSet: readonly CredentialField[];
  readonly unreachable: Unreachable | null;
  /** When a call to its storage last succeeded; null before the first. */
  readonly lastAnsweredAt: Date | null;
  readonly addedBy: MadeBy["author"];
  readonly addedAt: Date;
}

/** What a user gives to add a Files space; its credentials are kept apart from the record. */
export interface FilesSpaceToAdd {
  readonly id: string;
  readonly name: string;
  readonly settings: StorageSettings;
  readonly rootFolder: string | null;
  readonly credentialsSet: readonly CredentialField[];
}

export interface FilesSpaceChange<Event> {
  readonly filesSpace: FilesSpace;
  readonly event: Event;
}

/** A new Files space, once its connection check passed: it has answered just now. */
export function addFilesSpace(
  given: FilesSpaceToAdd,
  madeBy: MadeBy,
  now: Date,
): FilesSpaceChange<FilesSpaceAdded> {
  const filesSpace: FilesSpace = {
    ...given,
    unreachable: null,
    lastAnsweredAt: now,
    addedBy: madeBy.author,
    addedAt: now,
  };
  return { filesSpace, event: new FilesSpaceAdded(given.id, given.name, madeBy) };
}

/** Removing it: The Office forgets it; its files stay. */
export function removeFilesSpace(
  filesSpace: FilesSpace,
  madeBy: MadeBy,
): FilesSpaceChange<FilesSpaceRemoved> {
  return {
    filesSpace,
    event: new FilesSpaceRemoved(filesSpace.id, filesSpace.name, madeBy),
  };
}

/**
 * A call failed as unreachable or not allowed: Unreachable with the error since now, or since it
 * first was, keeping the newest error; undefined when nothing would change.
 */
export function markUnreachable(
  filesSpace: FilesSpace,
  error: string,
  now: Date,
): FilesSpaceChange<FilesSpaceBecameUnreachable> | undefined {
  if (filesSpace.unreachable?.error === error) return undefined;
  const since = filesSpace.unreachable?.since ?? now;
  return {
    filesSpace: { ...filesSpace, unreachable: { error, since } },
    event: new FilesSpaceBecameUnreachable(filesSpace.id, filesSpace.name, error, since),
  };
}

/**
 * A call succeeded: it answered now, which clears Unreachable. The event is there only when it was
 * Unreachable, as a call answering is no news otherwise.
 */
export function answered(
  filesSpace: FilesSpace,
  now: Date,
): { readonly filesSpace: FilesSpace; readonly event: FilesSpaceReachableAgain | undefined } {
  return {
    filesSpace: { ...filesSpace, unreachable: null, lastAnsweredAt: now },
    event:
      filesSpace.unreachable === null
        ? undefined
        : new FilesSpaceReachableAgain(filesSpace.id, filesSpace.name),
  };
}

/** A storage's sign-in settings, which change with its credentials while its place stays. */
const SIGN_IN_SETTINGS = ["accessKeyId", "userName", "domain"] as const;

/**
 * Its credentials and sign-in settings changed (spec §2.17, "Storage credentials"), once the
 * connection check passed with them: it answered now, which clears Unreachable. Refused with the
 * reason when the storage or its root folder would change, which isn't offered yet.
 */
export function changeSignIn(
  filesSpace: FilesSpace,
  settings: StorageSettings,
  credentialsGiven: readonly CredentialField[],
  madeBy: MadeBy,
  now: Date,
): {
  readonly filesSpace: FilesSpace;
  readonly events: readonly (FilesSpaceSignInChanged | FilesSpaceReachableAgain)[];
} {
  const credentialsSet = [
    ...new Set([...filesSpace.credentialsSet, ...credentialsGiven]),
  ].toSorted();
  const reachable = answered({ ...filesSpace, settings, credentialsSet }, now);
  return {
    filesSpace: reachable.filesSpace,
    events: [
      new FilesSpaceSignInChanged(filesSpace.id, filesSpace.name, credentialsSet, madeBy),
      ...(reachable.event === undefined ? [] : [reachable.event]),
    ],
  };
}

/**
 * Why the settings given change more than the sign-in: another storage, place or root folder, which
 * a later change offers (spec §2.17, "Changing a Files space's storage"); none when they don't.
 */
export function storageChangeProblems(
  filesSpace: FilesSpace,
  settings: StorageSettings,
  rootFolder: string | null,
): string[] {
  const samePlace =
    rootFolder === filesSpace.rootFolder && placeOf(settings) === placeOf(filesSpace.settings);
  return samePlace
    ? []
    : [
        "Changing a Files space's storage or root folder isn't offered yet: change only its credentials and sign-in.",
      ];
}

/**
 * The settings that name a storage's place, sign-in left out, sorted by key, as a record read back
 * from jsonb keeps its keys in another order.
 */
function placeOf(settings: StorageSettings): string {
  return JSON.stringify(
    Object.entries(settings)
      .filter(([key]) => !(SIGN_IN_SETTINGS as readonly string[]).includes(key))
      .toSorted(([one], [other]) => one.localeCompare(other)),
  );
}
