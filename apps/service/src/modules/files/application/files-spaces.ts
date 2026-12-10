import { randomUUID } from "node:crypto";
import { Injectable, Optional } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { addFilesSpace, removeFilesSpace, type FilesSpace } from "../domain/files-space.js";
import { FilesSpaceRenamed, ProjectSpaceUnset, type MadeBy } from "../domain/files-space-events.js";
import type { CredentialField, StorageSettings } from "../domain/files-space-records.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import { sameName } from "../domain/names.js";
import { StorageFailure } from "../domain/storage-failure.js";
import {
  storagePlaceProblems,
  type PlaceSurroundings,
  type PlaceTaken,
} from "../domain/storage-place.js";
import { FilesSpaceHistoryRepository } from "../ports/files-space-history-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { ProjectFolders } from "../ports/project-folders.js";
import {
  StorageAdapters,
  type StorageCredentials,
  type StoragePlace,
} from "../ports/storage-adapters.js";
import { ConnectionCheck } from "./connection-check.js";
import { FilesSpaceIndex } from "./files-space-index.js";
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
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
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

    const storage = await refusedOnFailure(async () => {
      await this.adapters.makeRoot(place);
      const opened = await this.adapters.open(place, given.credentials);
      await this.connectionCheck.run(opened);
      return opened;
    });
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
    await this.repository.add(filesSpace, given.credentials);
    try {
      await refusedOnFailure(() => this.index.readWhole(filesSpace, storage));
    } catch (error) {
      await this.repository.remove(id);
      throw error;
    }
    await this.events.publish(event);
    return this.get(id);
  }

  /**
   * Removes a Files space: The Office forgets it, its index, bin, History and Project spaces among
   * it; the storage's files stay untouched.
   */
  async remove(id: string, madeBy: MadeBy): Promise<void> {
    const { event } = removeFilesSpace(await this.get(id), madeBy);
    const unsetProjects = await this.repository.remove(id);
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
   * found any more takes none), the Office data directory and the Projects' folders, each
   * resolved through its symbolic links, and whether this is a test instance of The Office.
   */
  private async surroundings(): Promise<PlaceSurroundings> {
    const others: PlaceTaken[] = [];
    for (const other of await this.repository.list()) {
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
      inTestInstance: this.testInstance.on,
    };
  }
}

/** Runs `work`, a storage's failure answered as a refusal with the storage's own message. */
async function refusedOnFailure<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof StorageFailure) throw new FilesSpaceRefused([error.storageMessage]);
    throw error;
  }
}

function credentialsSetOf(credentials: StorageCredentials): CredentialField[] {
  return (Object.keys(credentials) as CredentialField[]).filter(
    (field) => (credentials[field] ?? "") !== "",
  );
}
