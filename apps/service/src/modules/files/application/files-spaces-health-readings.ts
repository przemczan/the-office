import { Injectable } from "@nestjs/common";
import type { FilesSpace, Unreachable } from "../domain/files-space.js";
import type { StorageKind } from "../domain/files-space-records.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import type { FilesSpaceStorage, SpaceLeft } from "../ports/files-space-storage.js";
import { refuseUnmounted } from "./connection-check.js";
import { FilesSpaceStorages } from "./files-space-storages.js";

/** One Files space as System health's Files spaces block shows it (spec §2.17, "System health"). */
export interface FilesSpaceHealthReading {
  readonly id: string;
  readonly name: string;
  readonly kind: StorageKind;
  /** Null when it is OK. */
  readonly unreachable: Unreachable | null;
  /** The last call to its storage that succeeded; null before the first. */
  readonly lastAnsweredAt: Date | null;
  /** In bytes; not reported for S3, SMB, or a storage that didn't answer. */
  readonly spaceLeft: SpaceLeft;
}

/**
 * Reads each Files space's state and space left for System health, as its tab opens and each
 * minute while it is visible (spec §2.17, "System health"); never by a poll of its own. The local
 * disk and SMB are called through `withStorage`, which sets or clears Unreachable and records the
 * answer; an S3-compatible Files space reports no space left, so it is never called.
 */
@Injectable()
export class FilesSpacesHealthReadings {
  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly storages: FilesSpaceStorages,
  ) {}

  /** Every Files space, in the repository's order; called side by side, so one slow storage waits alone. */
  async read(): Promise<readonly FilesSpaceHealthReading[]> {
    const filesSpaces = await this.repository.list();
    return Promise.all(filesSpaces.map((filesSpace) => this.readOne(filesSpace)));
  }

  private async readOne(filesSpace: FilesSpace): Promise<FilesSpaceHealthReading> {
    const kind = filesSpace.settings.kind;
    if (kind === "s3-compatible") return readingOf(filesSpace, "not-reported");
    const spaceLeft = await this.storages
      .withStorage(filesSpace, (storage) => spaceLeftOf(filesSpace, storage))
      .catch((): SpaceLeft => "not-reported");
    // Read again: the call just set or cleared Unreachable and when it last answered.
    const now = (await this.repository.get(filesSpace.id)) ?? filesSpace;
    return readingOf(now, spaceLeft);
  }
}

/**
 * The space left as the storage reports it. `.office/` is looked at first: an unmounted disk's
 * empty folder answers its own space left, and SMB's library, with no file-system size query, reports
 * none without reaching the share.
 */
async function spaceLeftOf(filesSpace: FilesSpace, storage: FilesSpaceStorage): Promise<SpaceLeft> {
  await refuseUnmounted(filesSpace, storage);
  return storage.spaceLeft();
}

function readingOf(filesSpace: FilesSpace, spaceLeft: SpaceLeft): FilesSpaceHealthReading {
  return {
    id: filesSpace.id,
    name: filesSpace.name,
    kind: filesSpace.settings.kind,
    unreachable: filesSpace.unreachable,
    lastAnsweredAt: filesSpace.lastAnsweredAt,
    spaceLeft,
  };
}
