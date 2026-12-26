import { randomUUID } from "node:crypto";
import { Injectable, Optional } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { CredentialMask } from "../domain/credential-mask.js";
import { RefusedFolders } from "../../engine/index.js";
import type { FilesSpaceCopyRecord } from "../domain/files-space-copy.js";
import {
  addFilesSpace,
  changeSignIn,
  changesPlace,
  placeChanged,
  removeFilesSpace,
  type FilesSpace,
} from "../domain/files-space.js";
import {
  FilesSpaceRenamed,
  FilesSpaceStorageChanged,
  ProjectSpaceUnset,
  type MadeBy,
} from "../domain/files-space-events.js";
import type { StorageSettings } from "../domain/files-space-records.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { isInOfficeFolder } from "../domain/office-folder.js";
import { sameName } from "../domain/names.js";
import { credentialsSetOf, type StorageCredentials } from "../domain/storage-credential.js";
import { StorageFailure } from "../domain/storage-failure.js";
import {
  storagePlaceProblems,
  type PlaceSurroundings,
  type PlaceTaken,
} from "../domain/storage-place.js";
import { FilesSpaceHistoryRepository } from "../ports/files-space-history-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { ProjectFolders } from "../ports/project-folders.js";
import { StorageAdapters, type StoragePlace } from "../ports/storage-adapters.js";
import { ConnectionCheck } from "./connection-check.js";
import { FilesSpaceCopies } from "./files-space-copies.js";
import { FilesSpaceCopyGate } from "./files-space-copy-gate.js";
import { FilesSpaceCredentialMasks } from "./files-space-credential-masks.js";
import { FilesSpaceIndex, listWhole } from "./files-space-index.js";
import { FilesSpaceStorages, storagePlaceOf } from "./files-space-storages.js";

/** What a user gives to add a Files space: its name, its storage and its credentials. */
export interface NewFilesSpaceGiven {
  readonly name: string;
  readonly settings: StorageSettings;
  /** A local-disk Files space's named folder, null for the default; an S3 key prefix; a share path. */
  readonly rootFolder: string | null;
  /** The storage's credentials, by field; none for the local disk. */
  readonly credentials: StorageCredentials;
}

/**
 * What a user gives to change a Files space's storage: its settings and root folder, and the
 * credentials to set, one left out keeping its value while the kind of storage stays; and, when the
 * place or root folder changes, what happens to its files.
 */
export interface StorageChangeGiven {
  readonly settings: StorageSettings;
  readonly rootFolder: string | null;
  readonly credentials: StorageCredentials;
  readonly files: StorageChangeFiles | undefined;
}

/** Copy the files there, or Use what is there (spec §2.17, "Changing a Files space's storage"). */
export type StorageChangeFiles = "copy" | "use-what-is-there";

/**
 * The Files spaces (spec §2.17, "Files space", "Storage" and "Removing a Files space"). Adding and
 * removing one are the users' alone (spec §2.17, "Who may do what"), so neither is an Office
 * action.
 */
@Injectable()
export class FilesSpaces {
  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly adapters: StorageAdapters,
    private readonly storages: FilesSpaceStorages,
    private readonly index: FilesSpaceIndex,
    private readonly connectionCheck: ConnectionCheck,
    private readonly projectFolders: ProjectFolders,
    private readonly officeData: OfficeDataDirectory,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
    private readonly history: FilesSpaceHistoryRepository,
    private readonly credentialMasks: FilesSpaceCredentialMasks,
    private readonly copyGate: FilesSpaceCopyGate,
    private readonly copies: FilesSpaceCopies,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
    // Engine's, which a test app's stand-in Engine may leave out.
    @Optional() private readonly refusedFolders?: RefusedFolders,
  ) {}

  /** Every Files space, by name. */
  list(): Promise<readonly FilesSpace[]> {
    return this.repository.list();
  }

  /** The Files space; `FilesSpaceNotFound` when there is none by that id. */
  async get(id: string): Promise<FilesSpace> {
    const filesSpace = await this.repository.get(id);
    if (filesSpace === undefined) throw FilesSpaceNotFound.filesSpace(id);
    return filesSpace;
  }

  /**
   * Adds a Files space: judges its place, makes its root folder where its kind makes one (the local
   * disk's default folder), then checks its storage (the connection check, which makes `.office/`
   * when it is missing), keeps it and reads it whole, so its index is complete
   * from the start. Refused (`FilesSpaceRefused`) with every reason the place breaks, or with the
   * storage's error when the check or the first read fails, keeping nothing.
   */
  async add(given: NewFilesSpaceGiven, madeBy: MadeBy): Promise<FilesSpace> {
    const id = randomUUID();
    const place: StoragePlace = {
      filesSpaceId: id,
      settings: given.settings,
      rootFolder: given.rootFolder,
    };
    const identity = await this.adapters.locate(place);
    const problems = storagePlaceProblems(
      {
        kind: given.settings.kind,
        namedFolder: given.settings.kind === "local-disk" ? given.rootFolder : null,
        identity,
      },
      await this.surroundings(),
    );
    if (problems.length > 0) throw new FilesSpaceRefused(problems);

    const mask = CredentialMask.of(given.name.trim(), given.credentials);
    const { filesSpace, event } = addFilesSpace(
      {
        id,
        name: given.name.trim(),
        settings: given.settings,
        rootFolder: given.rootFolder,
        credentialsSet: credentialsSetOf(given.credentials),
      },
      madeBy,
      this.schedule.now(),
    );
    try {
      const storage = await refusedOnFailure(mask, async () => {
        await this.adapters.makeRoot(place);
        const opened = await this.adapters.open(place, given.credentials);
        await this.connectionCheck.run(opened);
        return opened;
      });
      await this.repository.add(filesSpace, given.credentials);
      try {
        await refusedOnFailure(mask, () => this.index.readWhole(filesSpace, storage));
      } catch (error) {
        await this.repository.remove(id);
        throw error;
      }
    } catch (error) {
      // A Files space not kept lets go of the connection its storage opened.
      this.adapters.close(id);
      throw error;
    }
    await this.credentialMasks.refresh();
    await this.events.publish(event);
    return this.get(id);
  }

  /**
   * Changes a Files space's storage, the users' alone. With its place and root folder as they are,
   * only its credentials and sign-in settings change (spec §2.17, "Storage credentials"); otherwise
   * the files are copied there or the new place used as it is (spec §2.17, "Changing a Files
   * space's storage"). Either way the connection check runs on the place given first, its failure
   * refusing with the storage's error, credentials masked. Refused while it is being copied.
   */
  async changeStorage(id: string, given: StorageChangeGiven, madeBy: MadeBy): Promise<FilesSpace> {
    this.copyGate.refuseWhileCopying(id);
    const filesSpace = await this.get(id);
    if (!changesPlace(filesSpace, given.settings, given.rootFolder)) {
      return this.changeCredentials(filesSpace, given, madeBy);
    }
    if (given.files === undefined) {
      throw new FilesSpaceRefused([
        "Choose what happens to the files: Copy the files there, or Use what is there.",
      ]);
    }
    return this.changePlace(filesSpace, { ...given, files: given.files }, madeBy);
  }

  /**
   * Its credentials and sign-in settings changed, checked first; saved in one transaction, a
   * credential left out keeping its value.
   */
  private async changeCredentials(
    filesSpace: FilesSpace,
    given: StorageChangeGiven,
    madeBy: MadeBy,
  ): Promise<FilesSpace> {
    const { id } = filesSpace;
    const credentials = {
      ...(await this.repository.credentials(id, "current")),
      ...given.credentials,
    };
    const place: StoragePlace = {
      filesSpaceId: id,
      settings: given.settings,
      rootFolder: given.rootFolder,
    };
    // Checked apart, so the connection the Files space is using stays until the change is saved.
    await refusedOnFailure(CredentialMask.of(filesSpace.name, credentials), () =>
      this.adapters.withStorageApart(place, credentials, (storage) =>
        this.connectionCheck.run(storage),
      ),
    );
    const changed = await this.repository.updateWithCredentials(
      id,
      (held) =>
        changeSignIn(
          held,
          given.settings,
          credentialsSetOf(given.credentials),
          madeBy,
          this.schedule.now(),
        ),
      given.credentials,
    );
    if (changed === undefined) throw FilesSpaceNotFound.filesSpace(id);
    await this.credentialMasks.refresh();
    for (const event of changed.events) await this.events.publish(event);
    return changed.filesSpace;
  }

  /**
   * A new place or root folder: judged as a new Files space's place is, beside the others, then
   * made where its kind makes one and checked; then switched to at once and rescanned, or copied to
   * once it holds nothing but `.office/`. The old place's files are never deleted.
   */
  private async changePlace(
    filesSpace: FilesSpace,
    given: StorageChangeGiven & { readonly files: StorageChangeFiles },
    madeBy: MadeBy,
  ): Promise<FilesSpace> {
    const place: StoragePlace = {
      filesSpaceId: filesSpace.id,
      settings: given.settings,
      rootFolder: given.rootFolder,
    };
    const identity = await this.adapters.locate(place);
    const problems = storagePlaceProblems(
      {
        kind: given.settings.kind,
        namedFolder: given.settings.kind === "local-disk" ? given.rootFolder : null,
        identity,
      },
      await this.surroundings(filesSpace.id),
    );
    if (problems.length > 0) throw new FilesSpaceRefused(problems);
    // Another kind of storage keeps none of the old credentials; the same kind keeps those left out.
    const credentials =
      given.settings.kind === filesSpace.settings.kind
        ? { ...(await this.repository.credentials(filesSpace.id, "current")), ...given.credentials }
        : given.credentials;
    const mask = CredentialMask.of(filesSpace.name, credentials);
    const heldThere = await refusedOnFailure(mask, async () => {
      await this.adapters.makeRoot(place);
      return this.adapters.withStorageApart(place, credentials, async (storage) => {
        await this.connectionCheck.run(storage);
        return given.files === "copy" ? whatIsHeld(storage) : [];
      });
    });
    if (given.files === "copy") {
      if (heldThere.length > 0) {
        throw new FilesSpaceRefused([
          `The new storage isn't empty: it holds ${namesOf(heldThere)}. Copy the files only to an empty place, or Use what is there.`,
        ]);
      }
      await this.copies.start(filesSpace, place, credentials, madeBy);
      return this.get(filesSpace.id);
    }
    return this.useWhatIsThere(filesSpace, place, credentials, madeBy);
  }

  /**
   * Use what is there: switches to the new place at once and rescans it, so a file at the same path
   * keeps its id; the change goes on its History.
   */
  private async useWhatIsThere(
    filesSpace: FilesSpace,
    place: StoragePlace,
    credentials: StorageCredentials,
    madeBy: MadeBy,
  ): Promise<FilesSpace> {
    const now = this.schedule.now();
    const changed = await this.repository.updateReplacingCredentials(
      filesSpace.id,
      (held) => ({
        filesSpace: placeChanged(
          held,
          place.settings,
          place.rootFolder,
          credentialsSetOf(credentials),
          now,
        ),
      }),
      credentials,
    );
    if (changed === undefined) throw FilesSpaceNotFound.filesSpace(filesSpace.id);
    this.adapters.close(filesSpace.id);
    await this.credentialMasks.refresh();
    await this.history.add({
      filesSpaceId: filesSpace.id,
      change: "storage-changed",
      entryId: null,
      path: null,
      toPath: null,
      detail: { toStorageKind: place.settings.kind, copied: false },
      madeBy,
      at: now,
    });
    await this.events.publish(
      new FilesSpaceStorageChanged(filesSpace.id, filesSpace.name, place.settings.kind, madeBy),
    );
    await this.storages.withStorage(changed.filesSpace, (storage) =>
      this.index.readWhole(changed.filesSpace, storage),
    );
    return this.get(filesSpace.id);
  }

  /** The newest copy to a new storage of each of these Files spaces, running or ended, by id. */
  newestCopies(ids: readonly string[]): Promise<ReadonlyMap<string, FilesSpaceCopyRecord>> {
    return this.copies.newest(ids);
  }

  /** Cancel (spec §2.17, "The copy"): answers the Files space once its copy has ended. */
  async cancelCopy(id: string): Promise<FilesSpace> {
    await this.copies.cancel(await this.get(id));
    return this.get(id);
  }

  /**
   * Removes a Files space: The Office forgets it, its index, bin, History and Project spaces among
   * it; the storage's files stay untouched.
   */
  async remove(id: string, madeBy: MadeBy): Promise<void> {
    this.copyGate.refuseWhileCopying(id);
    const { event } = removeFilesSpace(await this.get(id), madeBy);
    const unsetProjects = await this.repository.remove(id);
    this.adapters.close(id);
    await this.credentialMasks.refresh();
    await this.events.publish(event);
    for (const projectId of unsetProjects) {
      await this.events.publish(new ProjectSpaceUnset(projectId, id, madeBy));
    }
  }

  /**
   * Renames a Files space, refused when another Files space has the name as names compare;
   * records the rename in its History and publishes `FilesSpaceRenamed`. Its files stay where
   * they are.
   */
  async rename(id: string, name: string, madeBy: MadeBy): Promise<FilesSpace> {
    this.copyGate.refuseWhileCopying(id);
    const newName = name.trim();
    const taken = (await this.repository.list()).find(
      (other) => other.id !== id && sameName(other.name, newName),
    );
    if (taken !== undefined) {
      throw new FilesSpaceRefused([`There is a Files space named ${taken.name} already.`]);
    }
    const renamed = await this.repository.update(id, (filesSpace) =>
      filesSpace.name === newName
        ? undefined
        : {
            filesSpace: { ...filesSpace, name: newName },
            event: new FilesSpaceRenamed(id, filesSpace.name, newName, madeBy),
          },
    );
    if (renamed === undefined) return this.get(id);
    await this.credentialMasks.refresh();
    const { event } = renamed;
    await this.history.add({
      filesSpaceId: id,
      change: "rename",
      entryId: null,
      path: null,
      toPath: null,
      detail: { from: event.from, name: event.name },
      madeBy,
      at: this.schedule.now(),
    });
    await this.events.publish(event);
    return renamed.filesSpace;
  }

  /**
   * Try again (spec §2.17, "Connection check"): runs the connection check, which clears
   * Unreachable when it passes. A failure comes back as the Files space's storage failure, the
   * Files space left Unreachable with the newest error.
   */
  async tryAgain(id: string): Promise<FilesSpace> {
    const filesSpace = await this.get(id);
    await this.storages.withStorage(filesSpace, (storage) => this.connectionCheck.run(storage));
    return this.get(id);
  }

  /**
   * What a place is judged against: the other Files spaces' places (one whose place can't be
   * found any more takes none; the one whose place changes isn't among them), the Office data
   * directory, the Projects' folders and the final checks' data folders, each resolved through its
   * symbolic links, and whether this is a test instance of The Office.
   */
  private async surroundings(changing?: string): Promise<PlaceSurroundings> {
    const others: PlaceTaken[] = [];
    for (const other of await this.repository.list()) {
      if (other.id === changing) continue;
      try {
        const identity = await this.adapters.locate(storagePlaceOf(other));
        others.push({ filesSpaceName: other.name, identity });
      } catch (error) {
        if (!(error instanceof FilesSpaceRefused) && !(error instanceof StorageFailure)) {
          throw error;
        }
      }
    }
    const projectFolders = await Promise.all(
      (await this.projectFolders.list()).map(async ({ name, path }) => ({
        name,
        folder: await this.adapters.resolveLocalFolder(path),
      })),
    );
    return {
      others,
      officeDataDirectory: await this.adapters.resolveLocalFolder(this.officeData.path),
      projectFolders,
      // Each is given as named and as resolved.
      secretFolders: this.refusedFolders?.secretFolders() ?? [],
      inTestInstance: this.testInstance.on,
    };
  }
}

/** What a place holds at its top, `.office/` left out, by name. */
async function whatIsHeld(storage: FilesSpaceStorage): Promise<string[]> {
  return (await listWhole(storage, ""))
    .map(({ name }) => name)
    .filter((name) => !isInOfficeFolder(name))
    .toSorted();
}

/** The names a refusal shows, the first few of them and how many more. */
function namesOf(names: readonly string[]): string {
  const shown = names.slice(0, NAMES_SHOWN).join(", ");
  return names.length > NAMES_SHOWN ? `${shown} and ${names.length - NAMES_SHOWN} more` : shown;
}

const NAMES_SHOWN = 5;

/**
 * Runs `work` on a storage not saved yet, its failure masked and answered as a refusal with the
 * storage's own message.
 */
async function refusedOnFailure<Result>(
  mask: CredentialMask,
  work: () => Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (thrown) {
    const error = mask.maskedError(thrown);
    if (error instanceof StorageFailure) throw new FilesSpaceRefused([error.storageMessage]);
    throw error;
  }
}
