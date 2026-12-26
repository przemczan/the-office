import { join } from "node:path";
import { Injectable, Logger, Optional, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { RefusedFolders, type FolderSource } from "../../engine/index.js";
import {
  FilesSpaceAdded,
  FilesSpaceRemoved,
  FilesSpaceStorageChanged,
} from "../domain/files-space-events.js";
import { FilesSpaceCopyRepository } from "../ports/files-space-copy-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { StorageAdapters, type StoragePlace } from "../ports/storage-adapters.js";

/**
 * The local-disk Files spaces' root folders, which Engine's hook refuses to every session's file
 * tools and shell (spec §2.17, "Reaching a Files space from a worktree"): kept in memory, so the
 * hook reads them at once on every check, loaded as the module starts and again whenever a Files
 * space is added or removed, and as its storage changes. A copy's new local-disk place counts from
 * the moment the copy starts. Each folder is given as named and resolved through its links. The
 * default folder, `<office-data>/files/<id>/`, is under The Office's data already; it is given all
 * the same.
 */
@Injectable()
export class FilesSpaceLocalRoots implements OnModuleInit, FolderSource {
  private readonly logger = new Logger(FilesSpaceLocalRoots.name);
  private read: readonly string[] = [];

  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly adapters: StorageAdapters,
    private readonly officeData: OfficeDataDirectory,
    private readonly events: EventBus,
    private readonly copies: FilesSpaceCopyRepository,
    // Engine's, which a test app's stand-in Engine may leave out: then no hook reads the folders.
    @Optional() private readonly refusedFolders?: RefusedFolders,
  ) {}

  async onModuleInit(): Promise<void> {
    this.refusedFolders?.registerFilesSpaceRoots(this);
    this.events.subscribe(FilesSpaceAdded, () => this.refresh());
    this.events.subscribe(FilesSpaceRemoved, () => this.refresh());
    this.events.subscribe(FilesSpaceStorageChanged, () => this.refresh());
    await this.refresh();
  }

  /** Each local-disk Files space's root folder, by its absolute path, as it was last read. */
  folders(): readonly string[] {
    return this.read;
  }

  /**
   * Reads the folders again from the Files spaces and the copies running; a change to a Files
   * space's storage or root folder calls it once the change is kept, and a copy before it writes.
   * A failed read keeps the folders read before.
   */
  async refresh(): Promise<void> {
    try {
      const places: StoragePlace[] = (await this.repository.list()).map((filesSpace) => ({
        filesSpaceId: filesSpace.id,
        settings: filesSpace.settings,
        rootFolder: filesSpace.rootFolder,
      }));
      for (const copy of await this.copies.running()) {
        places.push({ filesSpaceId: copy.filesSpaceId, ...copy.to });
      }
      const folders = new Set<string>();
      for (const place of places) {
        if (place.settings.kind !== "local-disk") continue;
        const folder =
          place.rootFolder ?? join(this.officeData.folder("files"), place.filesSpaceId);
        folders.add(folder);
        folders.add(await this.adapters.resolveLocalFolder(folder));
      }
      this.read = [...folders];
    } catch (error) {
      this.logger.warn(`The local-disk Files spaces' folders couldn't be read: ${String(error)}`);
    }
  }
}
