import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { CredentialMask } from "../domain/credential-mask.js";
import { answered, markUnreachable, type FilesSpace } from "../domain/files-space.js";
import { FilesSpaceStorageFailure } from "../domain/files-space-storage-failure.js";
import { StorageFailure } from "../domain/storage-failure.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import type { FilesSpaceStorage } from "../ports/files-space-storage.js";
import { StorageAdapters, type StoragePlace } from "../ports/storage-adapters.js";

/**
 * How long a call answering goes unrecorded while the Files space is reachable: "last answered"
 * is shown to the minute (System health), so not every call writes its row.
 */
export const LAST_ANSWERED_KEPT_EVERY_MS = 60_000;

/** A Files space's storage and root folder, as its record keeps them. */
export function storagePlaceOf(filesSpace: FilesSpace): StoragePlace {
  return {
    filesSpaceId: filesSpace.id,
    settings: filesSpace.settings,
    rootFolder: filesSpace.rootFolder,
  };
}

/**
 * The one way to a Files space's storage once it is added (spec §2.17, "Connection check"): each
 * call is tried, while Unreachable too; one that fails as unreachable or not allowed marks it
 * Unreachable, and one that succeeds clears that. A failure is answered naming the Files space.
 */
@Injectable()
export class FilesSpaceStorages {
  constructor(
    private readonly adapters: StorageAdapters,
    private readonly repository: FilesSpaceRepository,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  /**
   * Opens the Files space's storage with its credentials and runs `call` on it. A storage failure
   * comes back as a `FilesSpaceStorageFailure`, its kind kept; any other error as it was thrown.
   * Either has the Files space's credentials masked first, before it marks Unreachable or goes on.
   */
  async withStorage<Result>(
    filesSpace: FilesSpace,
    call: (storage: FilesSpaceStorage) => Promise<Result>,
  ): Promise<Result> {
    const credentials = await this.repository.credentials(filesSpace.id, "current");
    const mask = CredentialMask.of(filesSpace.name, credentials);
    let result: Result;
    try {
      const storage = await this.adapters.open(storagePlaceOf(filesSpace), credentials);
      result = await call(storage);
    } catch (thrown) {
      const error = mask.maskedError(thrown);
      if (!(error instanceof StorageFailure)) throw error;
      // Another Files space's failure, from a write across two, is that one's to mark.
      if (error instanceof FilesSpaceStorageFailure && error.filesSpaceId !== filesSpace.id) {
        throw error;
      }
      if (error.marksUnreachable) await this.markUnreachable(filesSpace, error.storageMessage);
      throw error instanceof FilesSpaceStorageFailure
        ? error
        : new FilesSpaceStorageFailure(filesSpace.id, filesSpace.name, error);
    }
    await this.answered(filesSpace);
    return result;
  }

  private async markUnreachable(filesSpace: FilesSpace, error: string): Promise<void> {
    const now = this.schedule.now();
    const change = await this.repository.update(filesSpace.id, (held) =>
      markUnreachable(held, error, now),
    );
    if (change !== undefined) await this.events.publish(change.event);
  }

  private async answered(filesSpace: FilesSpace): Promise<void> {
    const now = this.schedule.now();
    // Read as it is now, not as the caller held it, so a call that succeeds after another failed
    // clears Unreachable.
    const change = await this.repository.update(filesSpace.id, (held) =>
      isRecentlyAnswered(held, now) ? undefined : answered(held, now),
    );
    if (change?.event !== undefined) await this.events.publish(change.event);
  }
}

function isRecentlyAnswered(filesSpace: FilesSpace, now: Date): boolean {
  return (
    filesSpace.unreachable === null &&
    filesSpace.lastAnsweredAt !== null &&
    now.getTime() - filesSpace.lastAnsweredAt.getTime() < LAST_ANSWERED_KEPT_EVERY_MS
  );
}
