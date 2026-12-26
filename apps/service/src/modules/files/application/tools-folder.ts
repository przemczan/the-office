import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { FilesSpace, Unreachable } from "../domain/files-space.js";
import { FilesSpaceEntryMoved, ToolsFolderSet, type MadeBy } from "../domain/files-space-events.js";
import { FilesSpaceNotFound, FilesSpaceRefused } from "../domain/files-space-refused.js";
import {
  FilesSpaceIndexRepository,
  type IndexedEntry,
} from "../ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "../ports/files-space-repository.js";
import { ProjectNames } from "../ports/project-names.js";
import { ProjectSpaceRepository } from "../ports/project-space-repository.js";
import { ToolsFolderRepository } from "../ports/tools-folder-repository.js";
import { namingTheOverlapped, refuseOverlap } from "./folder-overlaps.js";

/** The tools' folder as Settings shows it, read now. */
export interface ToolsFolderShown {
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly folderId: string;
  /** Null once the folder is gone. */
  readonly path: string | null;
  readonly unreachable: Unreachable | null;
  readonly lastAnsweredAt: Date | null;
}

export interface ToolsFolderChoice {
  readonly filesSpaceId: string;
  readonly folderId: string;
}

/**
 * The tools' folder (spec §2.17, "The tools' folder"): one folder of a Files space, never overlapping
 * a Project space, kept by its id so it follows moves and renames, and unset with its Files space.
 */
@Injectable()
export class ToolsFolder implements OnModuleInit {
  constructor(
    private readonly repository: ToolsFolderRepository,
    private readonly projectSpaces: ProjectSpaceRepository,
    private readonly filesSpaces: FilesSpaceRepository,
    private readonly index: FilesSpaceIndexRepository,
    private readonly projectNames: ProjectNames,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(FilesSpaceEntryMoved, async ({ filesSpaceId, toFilesSpaceId }) => {
      if (toFilesSpaceId !== filesSpaceId) await this.repository.followFolder();
    });
  }

  async current(): Promise<ToolsFolderShown | undefined> {
    const setting = await this.repository.current();
    if (setting === undefined) return undefined;
    const filesSpace = await this.filesSpaces.get(setting.filesSpaceId);
    return filesSpace && this.shown(filesSpace, setting.folderEntryId);
  }

  /** Refuses (`FilesSpaceRefused`) a folder that `set` would, naming the Project it overlaps. */
  async check(choice: ToolsFolderChoice): Promise<void> {
    const { filesSpace, folder } = await this.chosen(choice);
    const placed = await this.projectSpaces.placedIn(filesSpace.id);
    await namingTheOverlapped(this.projectNames, async () =>
      refuseOverlap(undefined, filesSpace, folder, placed),
    );
  }

  async set(choice: ToolsFolderChoice, madeBy: MadeBy): Promise<ToolsFolderShown> {
    const { filesSpace, folder } = await this.chosen(choice);
    const setting = {
      filesSpaceId: filesSpace.id,
      folderEntryId: folder.id,
      setBy: madeBy.author,
      setAt: this.schedule.now(),
    };
    await namingTheOverlapped(this.projectNames, () =>
      this.repository.set(setting, (placed) =>
        refuseOverlap(undefined, filesSpace, folder, placed),
      ),
    );
    await this.events.publish(new ToolsFolderSet(filesSpace.id, folder.id, madeBy));
    return this.shown(filesSpace, folder.id);
  }

  /** The folder chosen, refused when it is a file or its Files space's root. */
  private async chosen({ filesSpaceId, folderId }: ToolsFolderChoice): Promise<{
    readonly filesSpace: FilesSpace;
    readonly folder: IndexedEntry;
  }> {
    const filesSpace = await this.filesSpaces.get(filesSpaceId);
    if (filesSpace === undefined) throw FilesSpaceNotFound.filesSpace(filesSpaceId);
    const folder = await this.index.entry(filesSpace.id, folderId);
    if (folder === undefined) throw FilesSpaceNotFound.entry(filesSpace.name, folderId);
    if (folder.kind !== "folder") {
      throw new FilesSpaceRefused([`${folder.path} is a file; the tools' folder is a folder.`]);
    }
    if (folder.parentId === null) {
      throw new FilesSpaceRefused([
        `The tools' folder is a folder in ${filesSpace.name}, never its root folder.`,
      ]);
    }
    return { filesSpace, folder };
  }

  private async shown(filesSpace: FilesSpace, folderId: string): Promise<ToolsFolderShown> {
    const folder = await this.index.entry(filesSpace.id, folderId);
    return {
      filesSpaceId: filesSpace.id,
      filesSpaceName: filesSpace.name,
      folderId,
      path: folder?.path ?? null,
      unreachable: filesSpace.unreachable,
      lastAnsweredAt: filesSpace.lastAnsweredAt,
    };
  }
}
