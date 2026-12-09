import { Module, type DynamicModule, type ModuleMetadata, type Type } from "@nestjs/common";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { EngineModule } from "../engine/index.js";
import { FilesSpaceEntriesController } from "./adapters/http/files-space-entries.controller.js";
import { FilesSpaceOfficeActionsController } from "./adapters/http/files-space-office-actions.controller.js";
import { FilesSpaceSettingsController } from "./adapters/http/files-space-settings.controller.js";
import { FilesSpacesController } from "./adapters/http/files-spaces.controller.js";
import { FilesSpaceOfficeActions } from "./adapters/office-actions/files-space-office-actions.js";
import { PostgresFilesSpaceIndex } from "./adapters/postgres/postgres-files-space-index.js";
import { PostgresFilesSpaceRepository } from "./adapters/postgres/postgres-files-space-repository.js";
import { PostgresFilesSpaceSettings } from "./adapters/postgres/postgres-files-space-settings.js";
import { StorageAdaptersByKind } from "./adapters/storage-adapters/storage-adapters-by-kind.js";
import { FilesSpaceWebEvents } from "./adapters/websocket/files-space-web-events.js";
import { ConnectionCheck } from "./application/connection-check.js";
import { FilesSpaceIndex } from "./application/files-space-index.js";
import { FilesSpaceOfficeSettings } from "./application/files-space-office-settings.js";
import { FilesSpaceSearch } from "./application/files-space-search.js";
import { FilesSpaceStorages } from "./application/files-space-storages.js";
import { FilesSpaces } from "./application/files-spaces.js";
import { FileKinds } from "./ports/file-kinds.js";
import { FilesSpaceIndexRepository } from "./ports/files-space-index-repository.js";
import { FilesSpaceRepository } from "./ports/files-space-repository.js";
import { FilesSpaceSettingsStore } from "./ports/files-space-settings-store.js";
import { ProjectFolders } from "./ports/project-folders.js";
import { SessionPeople } from "./ports/session-people.js";
import { StorageAdapters } from "./ports/storage-adapters.js";

export interface FilesModuleOptions {
  /**
   * The modules that provide the ports' bindings below: Projects' `ProjectService`, Work's
   * `FileJudgements` and Conversations' `SessionThreads`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
  /** Projects' `ProjectService`: the Projects' folders, which no local-disk Files space may touch. */
  readonly projectFolders: Type<ProjectFolders>;
  /** Work's `FileJudgements`: a file's kind and text, judged as an Attachment's are. */
  readonly fileKinds: Type<FileKinds>;
  /** Conversations' `SessionThreads`: the person at work in an engine session, and on what. */
  readonly sessionPeople: Type<SessionPeople>;
}

/**
 * The Files module (spec §5.3, "Files is its own module"): the Files spaces, their index and
 * search, and their Office settings. It imports no other module's code: the composition root binds
 * its ports to Projects, Work and Conversations.
 */
@Module({})
export class FilesModule {
  static register({
    imports,
    projectFolders,
    fileKinds,
    sessionPeople,
  }: FilesModuleOptions): DynamicModule {
    return {
      module: FilesModule,
      imports: [...imports, EngineModule, ScheduleModule],
      controllers: [
        FilesSpacesController,
        FilesSpaceEntriesController,
        FilesSpaceSettingsController,
        FilesSpaceOfficeActionsController,
      ],
      providers: [
        { provide: FilesSpaceRepository, useClass: PostgresFilesSpaceRepository },
        { provide: FilesSpaceIndexRepository, useClass: PostgresFilesSpaceIndex },
        { provide: FilesSpaceSettingsStore, useClass: PostgresFilesSpaceSettings },
        { provide: StorageAdapters, useClass: StorageAdaptersByKind },
        { provide: ProjectFolders, useExisting: projectFolders },
        { provide: FileKinds, useExisting: fileKinds },
        { provide: SessionPeople, useExisting: sessionPeople },
        ConnectionCheck,
        FilesSpaceIndex,
        FilesSpaceOfficeSettings,
        FilesSpaceSearch,
        FilesSpaceStorages,
        FilesSpaces,
        FilesSpaceOfficeActions,
        FilesSpaceWebEvents,
      ],
      exports: [FilesSpaces, FilesSpaceIndex, FilesSpaceSearch, FilesSpaceOfficeSettings],
    };
  }
}
