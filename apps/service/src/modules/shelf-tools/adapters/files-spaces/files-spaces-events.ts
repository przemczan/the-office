import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import {
  FilesSpaceBecameUnreachable,
  FilesSpaceEntryMoved,
  FilesSpaceReachableAgain,
  FilesSpaceRefusedAsFull,
  FilesSpaceRemoved,
  FilesSpaceWriteSucceeded,
  ToolsFolderSet,
} from "../../../files/index.js";
import { ToolFolders } from "../../application/tool-folders.js";

/** What happens to the Files spaces, as the tools' folders go by it. */
@Injectable()
export class FilesSpacesEvents implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly folders: ToolFolders,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(ToolsFolderSet, () => this.folders.toolsFolderSet());
    this.bus.subscribe(FilesSpaceReachableAgain, () => this.folders.reachableAgain());
    this.bus.subscribe(FilesSpaceBecameUnreachable, () => this.folders.becameUnreachable());
    this.bus.subscribe(FilesSpaceRemoved, ({ filesSpaceId }) =>
      this.folders.filesSpaceRemoved(filesSpaceId),
    );
    this.bus.subscribe(FilesSpaceEntryMoved, ({ filesSpaceId, toFilesSpaceId }) =>
      filesSpaceId === toFilesSpaceId ? undefined : this.folders.movedOutOf(filesSpaceId),
    );
    this.bus.subscribe(FilesSpaceRefusedAsFull, ({ filesSpaceId }) =>
      this.folders.becameFull(filesSpaceId),
    );
    this.bus.subscribe(FilesSpaceWriteSucceeded, ({ filesSpaceId }) =>
      this.folders.tookAWrite(filesSpaceId),
    );
  }
}
