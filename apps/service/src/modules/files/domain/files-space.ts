import {
  FilesSpaceAdded,
  FilesSpaceBecameUnreachable,
  FilesSpaceReachableAgain,
  FilesSpaceRemoved,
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
