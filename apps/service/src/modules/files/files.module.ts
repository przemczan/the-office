import {
  Module,
  RequestMethod,
  type DynamicModule,
  type MiddlewareConsumer,
  type ModuleMetadata,
  type NestModule,
  type Type,
} from "@nestjs/common";
import { uploadBody } from "../../platform/http/upload-body.js";
import { ExternalCallsModule } from "../../platform/external-calls/external-calls.module.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { EngineModule } from "../engine/index.js";
import { FilesSpaceBinController } from "./adapters/http/files-space-bin.controller.js";
import { FilesSpaceDownloadsController } from "./adapters/http/files-space-downloads.controller.js";
import { FilesSpaceEntriesController } from "./adapters/http/files-space-entries.controller.js";
import { FilesSpaceHistoryController } from "./adapters/http/files-space-history.controller.js";
import { FilesSpaceOfficeActionsController } from "./adapters/http/files-space-office-actions.controller.js";
import { FilesSpaceSettingsController } from "./adapters/http/files-space-settings.controller.js";
import {
  FILES_SPACE_UPLOAD_PART_ROUTE,
  FilesSpaceUploadsController,
} from "./adapters/http/files-space-uploads.controller.js";
import { FilesSpacesController } from "./adapters/http/files-spaces.controller.js";
import { FilesSpaceOfficeActions } from "./adapters/office-actions/files-space-office-actions.js";
import { FilesSpaceOfficeTools } from "./adapters/office-tools/files-space-office-tools.js";
import { PostgresFilesSpaceBin } from "./adapters/postgres/postgres-files-space-bin.js";
import { PostgresFilesSpaceHistory } from "./adapters/postgres/postgres-files-space-history.js";
import { PostgresFilesSpaceIndex } from "./adapters/postgres/postgres-files-space-index.js";
import { PostgresFilesSpaceRepository } from "./adapters/postgres/postgres-files-space-repository.js";
import { PostgresFilesSpaceSettings } from "./adapters/postgres/postgres-files-space-settings.js";
import { PostgresFilesSpaceCopies } from "./adapters/postgres/postgres-files-space-copies.js";
import { PostgresFilesSpaceUploads } from "./adapters/postgres/postgres-files-space-uploads.js";
import { PostgresProjectSpaces } from "./adapters/postgres/postgres-project-spaces.js";
import { PostgresToolsFolder } from "./adapters/postgres/postgres-tools-folder.js";
import {
  ConnectedStorageMakers,
  StorageAdaptersByKind,
} from "./adapters/storage-adapters/storage-adapters-by-kind.js";
import { FilesSpaceWebEvents } from "./adapters/websocket/files-space-web-events.js";
import { UPLOAD_PART_BYTES } from "./domain/upload.js";
import { ConnectionCheck } from "./application/connection-check.js";
import { FilesSpaceCredentialMasks } from "./application/files-space-credential-masks.js";
import { FilesSpaceAttachmentSaves } from "./application/files-space-attachment-saves.js";
import { FilesSpaceBin } from "./application/files-space-bin.js";
import { FilesSpaceBriefs } from "./application/files-space-briefs.js";
import { FilesSpaceChangeNotices } from "./application/files-space-change-notices.js";
import { FilesSpaceDownloads } from "./application/files-space-downloads.js";
import { FilesSpaceFileReads } from "./application/files-space-file-reads.js";
import { FilesSpaceFiles } from "./application/files-space-files.js";
import { FilesSpaceHistory } from "./application/files-space-history.js";
import { FilesSpaceIndex } from "./application/files-space-index.js";
import { FilesSpaceLinkedCounts } from "./application/files-space-linked-counts.js";
import { FilesSpaceLinkedFrom } from "./application/files-space-linked-from.js";
import { FilesSpaceLinkSource } from "./application/files-space-link-source.js";
import { FilesSpaceLinkStates } from "./application/files-space-link-states.js";
import { FilesSpaceCopies } from "./application/files-space-copies.js";
import { FilesSpaceCopyGate } from "./application/files-space-copy-gate.js";
import { FilesSpaceLocalRoots } from "./application/files-space-local-roots.js";
import { FilesSpaceOfficeSettings } from "./application/files-space-office-settings.js";
import { FilesSpaceSearch } from "./application/files-space-search.js";
import { FilesSpaceStorages } from "./application/files-space-storages.js";
import { FilesSpacesHealthReadings } from "./application/files-spaces-health-readings.js";
import { FilesSpaceTransfers } from "./application/files-space-transfers.js";
import { FilesSpaceUploads } from "./application/files-space-uploads.js";
import { FilesSpaceWhereabouts } from "./application/files-space-whereabouts.js";
import { FilesSpaceWorksPlaces } from "./application/files-space-works-places.js";
import { FilesSpaceWorktrees } from "./application/files-space-worktrees.js";
import { FilesSpaceWrites } from "./application/files-space-writes.js";
import { FilesSpaces } from "./application/files-spaces.js";
import { KeptFolderHolders } from "./application/kept-folder-holders.js";
import { KeptFolders } from "./application/kept-folders.js";
import { KeptFolderMoves } from "./application/kept-folder-moves.js";
import { KeptFolderPaths } from "./application/kept-folder-paths.js";
import { ProjectSpaces } from "./application/project-spaces.js";
import { ToolsFolder } from "./application/tools-folder.js";
import { ToolsFolderGuard } from "./application/tools-folder-guard.js";
import { AttachmentContents } from "./ports/attachment-contents.js";
import { FileKinds } from "./ports/file-kinds.js";
import { FilesSpaceBinRepository } from "./ports/files-space-bin-repository.js";
import { FilesSpaceHistoryRepository } from "./ports/files-space-history-repository.js";
import { FilesSpaceIndexRepository } from "./ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "./ports/files-space-repository.js";
import { FilesSpaceSettingsStore } from "./ports/files-space-settings-store.js";
import { FilesSpaceCopyRepository } from "./ports/files-space-copy-repository.js";
import { FilesSpaceUploadRepository } from "./ports/files-space-upload-repository.js";
import { ProjectFolders } from "./ports/project-folders.js";
import { ProjectNames } from "./ports/project-names.js";
import { ProjectSpaceRepository } from "./ports/project-space-repository.js";
import { RoleAuthorities } from "./ports/role-authorities.js";
import { SessionPeople } from "./ports/session-people.js";
import { StorageAdapters } from "./ports/storage-adapters.js";
import { ToolsFolderRepository } from "./ports/tools-folder-repository.js";
import { WorkPlaces } from "./ports/work-places.js";
import { WorkWorktrees } from "./ports/work-worktrees.js";

export interface FilesModuleOptions {
  /**
   * The modules that provide the ports' bindings below: Projects' `ProjectService`, Work's
   * `FileJudgements`, `ThreadWorkPlaces`, `ThreadWorktrees` and `AttachmentContentsOfWork`,
   * Conversations' `SessionThreads`, and People's `RoleCards`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
  /** Projects' `ProjectService`: the Projects' folders, which no local-disk Files space may touch. */
  readonly projectFolders: Type<ProjectFolders>;
  /** Projects' `ProjectService`: the Projects' names, for their Project spaces. */
  readonly projectNames: Type<ProjectNames>;
  /** Work's `FileJudgements`: a file's kind and text, judged as an Attachment's are. */
  readonly fileKinds: Type<FileKinds>;
  /** Conversations' `SessionThreads`: the person at work in an engine session, and on what. */
  readonly sessionPeople: Type<SessionPeople>;
  /** Work's `ThreadWorkPlaces`: a Thread's work and what its places are made of. */
  readonly workPlaces: Type<WorkPlaces>;
  /** Work's `ThreadWorktrees`: the Task's worktree a Thread works in. */
  readonly workWorktrees: Type<WorkWorktrees>;
  /** Work's `AttachmentContentsOfWork`: a file Attachment's file, for Save to a Files space. */
  readonly attachmentContents: Type<AttachmentContents>;
  /** People's `RoleCards`: a Role's Authority in effect, for Read files through a link. */
  readonly roleAuthorities: Type<RoleAuthorities>;
}

/**
 * The Files module (spec §5.3, "Files is its own module"): the Files spaces, their index and
 * search, their Office settings and the Projects' Project spaces. It imports no other module's code: the composition root binds
 * its ports to Projects, Work and Conversations.
 */
@Module({})
export class FilesModule implements NestModule {
  static register({
    imports,
    projectFolders,
    projectNames,
    fileKinds,
    sessionPeople,
    workPlaces,
    workWorktrees,
    attachmentContents,
    roleAuthorities,
  }: FilesModuleOptions): DynamicModule {
    return {
      module: FilesModule,
      imports: [...imports, EngineModule, ExternalCallsModule, ScheduleModule],
      controllers: [
        FilesSpacesController,
        FilesSpaceEntriesController,
        FilesSpaceDownloadsController,
        FilesSpaceBinController,
        FilesSpaceHistoryController,
        FilesSpaceSettingsController,
        FilesSpaceOfficeActionsController,
        FilesSpaceUploadsController,
      ],
      providers: [
        { provide: FilesSpaceRepository, useClass: PostgresFilesSpaceRepository },
        { provide: FilesSpaceIndexRepository, useClass: PostgresFilesSpaceIndex },
        { provide: FilesSpaceSettingsStore, useClass: PostgresFilesSpaceSettings },
        { provide: FilesSpaceBinRepository, useClass: PostgresFilesSpaceBin },
        { provide: FilesSpaceHistoryRepository, useClass: PostgresFilesSpaceHistory },
        ConnectedStorageMakers,
        { provide: StorageAdapters, useClass: StorageAdaptersByKind },
        FilesSpaceCredentialMasks,
        { provide: ProjectSpaceRepository, useClass: PostgresProjectSpaces },
        { provide: ToolsFolderRepository, useClass: PostgresToolsFolder },
        KeptFolderHolders,
        ToolsFolderGuard,
        { provide: ProjectFolders, useExisting: projectFolders },
        { provide: ProjectNames, useExisting: projectNames },
        { provide: FileKinds, useExisting: fileKinds },
        { provide: SessionPeople, useExisting: sessionPeople },
        { provide: WorkPlaces, useExisting: workPlaces },
        { provide: WorkWorktrees, useExisting: workWorktrees },
        { provide: AttachmentContents, useExisting: attachmentContents },
        { provide: RoleAuthorities, useExisting: roleAuthorities },
        FilesSpaceChangeNotices,
        ConnectionCheck,
        FilesSpaceIndex,
        FilesSpaceOfficeSettings,
        FilesSpaceSearch,
        FilesSpaceStorages,
        FilesSpaces,
        FilesSpaceWrites,
        FilesSpaceFiles,
        FilesSpaceHistory,
        FilesSpaceDownloads,
        FilesSpaceTransfers,
        FilesSpaceBin,
        ProjectSpaces,
        KeptFolderPaths,
        KeptFolderMoves,
        KeptFolders,
        ToolsFolder,
        FilesSpaceLinkedFrom,
        FilesSpaceLinkedCounts,
        FilesSpaceWhereabouts,
        FilesSpaceLinkStates,
        FilesSpaceLinkSource,
        FilesSpaceAttachmentSaves,
        FilesSpaceOfficeActions,
        FilesSpaceWebEvents,
        { provide: FilesSpaceUploadRepository, useClass: PostgresFilesSpaceUploads },
        FilesSpaceUploads,
        FilesSpaceWorksPlaces,
        FilesSpaceFileReads,
        FilesSpaceWorktrees,
        FilesSpaceBriefs,
        FilesSpaceLocalRoots,
        FilesSpaceOfficeTools,
        { provide: FilesSpaceCopyRepository, useClass: PostgresFilesSpaceCopies },
        FilesSpaceCopyGate,
        FilesSpaceCopies,
        FilesSpacesHealthReadings,
      ],
      exports: [
        FilesSpaces,
        FilesSpacesHealthReadings,
        FilesSpaceCredentialMasks,
        FilesSpaceIndex,
        FilesSpaceSearch,
        FilesSpaceOfficeSettings,
        FilesSpaceBin,
        FilesSpaceCopies,
        ProjectSpaces,
        KeptFolderHolders,
        KeptFolders,
        ToolsFolder,
        FilesSpaceLinkedFrom,
        FilesSpaceBriefs,
        FilesSpaceLinkSource,
        FilesSpaceChangeNotices,
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    // One part at most, so a part over its size is refused before it is read whole.
    consumer
      .apply(uploadBody(UPLOAD_PART_BYTES))
      .forRoutes({ path: FILES_SPACE_UPLOAD_PART_ROUTE, method: RequestMethod.PUT });
  }
}
