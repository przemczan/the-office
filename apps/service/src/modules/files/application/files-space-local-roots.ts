import { join } from "node:path";
import { Injectable, Logger, Optional, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { FilesSpaceRoots } from "../../engine/index.js";
import { FilesSpaceAdded, FilesSpaceRemoved } from "../domain/files-space-events.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { StorageAdapters } from "../ports/storage-adapters.js";

/**
 * The local-disk Files spaces' root folders, which Engine's hook refuses to every session's file
 * tools and shell (spec §2.17, "Reaching a Files space from a worktree"): kept in memory, so the
 * hook reads them at once on every check, loaded as the module starts and again whenever a Files
 * space is added or removed. Each folder is given as named and resolved through its links. The
 * default folder, `<office-data>/files/<id>/`, is under The Office's data already; it is given all
 * the same.
 */
@Injectable()
export class FilesSpaceLocalRoots implements OnModuleInit {
  private readonly logger = new Logger(FilesSpaceLocalRoots.name);
  private folders: readonly string[] = [];

  constructor(
    private readonly repository: FilesSpaceRepository,
    private readonly adapters: StorageAdapters,
    private readonly officeData: OfficeDataDirectory,
    private readonly events: EventBus,
    // Engine's, which a test app's stand-in Engine may leave out: then no hook reads the folders.
    @Optional() private readonly hookRoots?: FilesSpaceRoots,
  ) {}

  async onModuleInit(): Promise<void> {
    this.hookRoots?.register(this);
    this.events.subscribe(FilesSpaceAdded, () => this.refresh());
    this.events.subscribe(FilesSpaceRemoved, () => this.refresh());
    await this.refresh();
  }

  /** Each local-disk Files space's root folder, by its absolute path, as it was last read. */
  roots(): readonly string[] {
    return this.folders;
  }

  /**
   * Reads the folders again from the Files spaces; a later Task changing a Files space's storage
   * or folder calls it once the change is kept. A failed read keeps the folders read before.
   */
  async refresh(): Promise<void> {
    try {
      const folders = new Set<string>();
      for (const filesSpace of await this.repository.list()) {
        if (filesSpace.settings.kind !== "local-disk") continue;
        const folder =
          filesSpace.rootFolder ?? join(this.officeData.folder("files"), filesSpace.id);
        folders.add(folder);
        folders.add(await this.adapters.resolveLocalFolder(folder));
      }
      this.folders = [...folders];
    } catch (error) {
      this.logger.warn(`The local-disk Files spaces' folders couldn't be read: ${String(error)}`);
    }
  }
}
