import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { FilesSpaceWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import {
  FilesSpaceAdded,
  FilesSpaceBecameUnreachable,
  FilesSpaceCopyEnded,
  FilesSpaceCopyProgressed,
  FilesSpaceCopyStarted,
  FilesSpaceFolderChanged,
  FilesSpaceReachableAgain,
  FilesSpaceRemoved,
  FilesSpaceRenamed,
  FilesSpaceRescanned,
  FilesSpaceSettingsChanged,
  FilesSpaceSignInChanged,
  FilesSpaceStorageChanged,
  FilesSpaceTransferProgressed,
  ProjectSpaceSet,
  ProjectSpaceUnset,
  ToolsFolderSet,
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
 * A Files space added, removed, renamed, its sign-in or storage changed, Unreachable, reachable
 * again, read again whole, or with a Project space set or unset or the tools' folder set in it,
 * reaches the web as `files-space.changed`, so its lists read it again, as does its copy to a new storage starting,
 * going on (with its progress) and ending; a folder's entries changing as
 * `files-space-folder.changed`; a long move's or copy's progress as
 * `files-space-transfer.progress`; the Upload size limit or Bin period changing as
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
    this.forwarding.forward(FilesSpaceRenamed, changed);
    this.forwarding.forward(FilesSpaceSignInChanged, changed);
    this.forwarding.forward(FilesSpaceStorageChanged, changed);
    this.forwarding.forward(
      FilesSpaceCopyProgressed,
      ({ filesSpaceId, files, bytes }): WebEventOf<"files-space.changed"> => ({
        type: "files-space.changed",
        filesSpaceId,
        copy: { files, bytes },
      }),
    );
    this.forwarding.forward(FilesSpaceCopyStarted, changed);
    this.forwarding.forward(FilesSpaceCopyEnded, changed);
    this.forwarding.forward(ProjectSpaceSet, changed);
    this.forwarding.forward(ProjectSpaceUnset, changed);
    this.forwarding.forward(ToolsFolderSet, changed);
    this.forwarding.forward(
      FilesSpaceFolderChanged,
      ({ filesSpaceId, folderId }): WebEventOf<"files-space-folder.changed"> => ({
        type: "files-space-folder.changed",
        filesSpaceId,
        folderId,
      }),
    );
    this.forwarding.forward(
      FilesSpaceTransferProgressed,
      ({
        transferId,
        filesSpaceId,
        files,
        bytes,
      }): WebEventOf<"files-space-transfer.progress"> => ({
        type: "files-space-transfer.progress",
        transferId,
        filesSpaceId,
        files,
        bytes,
      }),
    );
    this.forwarding.forward(
      FilesSpaceSettingsChanged,
      (): WebEventOf<"files-space-settings.changed"> => ({ type: "files-space-settings.changed" }),
    );
  }
}
