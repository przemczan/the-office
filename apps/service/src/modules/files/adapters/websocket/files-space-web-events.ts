import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { FilesSpaceWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import {
  FilesSpaceAdded,
  FilesSpaceBecameUnreachable,
  FilesSpaceFolderChanged,
  FilesSpaceReachableAgain,
  FilesSpaceRemoved,
  FilesSpaceRescanned,
  FilesSpaceSettingsChanged,
} from "../../domain/files-space-events.js";

type WebEventOf<Type extends FilesSpaceWebEvent["type"]> = Omit<
  Extract<FilesSpaceWebEvent, { type: Type }>,
  "occurredAt"
>;

function changed({
  filesSpaceId,
}: {
  readonly filesSpaceId: string;
}): WebEventOf<"files-space.changed"> {
  return { type: "files-space.changed", filesSpaceId };
}

/**
 * A Files space added, removed, Unreachable, reachable again or read again whole reaches the web
 * as `files-space.changed`, so its lists read it again; a folder's entries changing as
 * `files-space-folder.changed`; the Upload size limit or Bin period changing as
 * `files-space-settings.changed`.
 */
@Injectable()
export class FilesSpaceWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(FilesSpaceAdded, changed);
    this.forwarding.forward(FilesSpaceRemoved, changed);
    this.forwarding.forward(FilesSpaceBecameUnreachable, changed);
    this.forwarding.forward(FilesSpaceReachableAgain, changed);
    this.forwarding.forward(FilesSpaceRescanned, changed);
    this.forwarding.forward(
      FilesSpaceFolderChanged,
      ({ filesSpaceId, folderId }): WebEventOf<"files-space-folder.changed"> => ({
        type: "files-space-folder.changed",
        filesSpaceId,
        folderId,
      }),
    );
    this.forwarding.forward(
      FilesSpaceSettingsChanged,
      (): WebEventOf<"files-space-settings.changed"> => ({ type: "files-space-settings.changed" }),
    );
  }
}
