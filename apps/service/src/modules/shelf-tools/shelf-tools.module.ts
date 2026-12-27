import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { OfficeAddresses } from "../../platform/http/office-addresses.js";
import { OfficeDataDirectory } from "../../platform/office-data/office-data-directory.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { instanceIdOf, officeLabels } from "../run-environments/index.js";
import { ConversationsSessionMakers } from "./adapters/conversations/conversations-session-makers.js";
import { ConversationsToolThreads } from "./adapters/conversations/conversations-tool-threads.js";
import { ConversationsOfficePeople } from "./adapters/conversations/conversations-office-people.js";
import { ConversationsOfficeThreads } from "./adapters/conversations/conversations-office-threads.js";
import { ToolQuestionEvents } from "./adapters/conversations/tool-question-events.js";
import { ShelfToolMentions } from "./adapters/conversations/shelf-tool-mentions.js";
import { FolderExampleTools } from "./adapters/files/folder-example-tools.js";
import { FolderOfficeFonts } from "./adapters/files/folder-office-fonts.js";
import { FilesSpacesEvents } from "./adapters/files-spaces/files-spaces-events.js";
import { FilesSpacesToolFileStore } from "./adapters/files-spaces/files-spaces-tool-file-store.js";
import { FilesSpacesToolsFolderSetting } from "./adapters/files-spaces/files-spaces-tools-folder-setting.js";
import { OpenTools } from "./adapters/http/open-tools.js";
import { ShelfToolCallsController } from "./adapters/http/shelf-tool-calls.controller.js";
import { ShelfToolDataController } from "./adapters/http/shelf-tool-data.controller.js";
import { ShelfToolFilesController } from "./adapters/http/shelf-tool-files.controller.js";
import { ShelfToolOfficeActionsController } from "./adapters/http/shelf-tool-office-actions.controller.js";
import { ShelfToolRecordController } from "./adapters/http/shelf-tool-record.controller.js";
import { ShelfToolsController } from "./adapters/http/shelf-tools.controller.js";
import { ShelfToolsFolderController } from "./adapters/http/shelf-tools-folder.controller.js";
import { ToolPagesController } from "./adapters/http/tool-pages.controller.js";
import { UsersOwnTab } from "./adapters/http/users-own-tab.js";
import { DockerBackgroundContainers } from "./adapters/containers/docker-background-containers.js";
import { GitHubOfficeRepositories } from "./adapters/github/github-office-repositories.js";
import { InstalledAppsOfficeInstalledApps } from "./adapters/installed-apps/installed-apps-office-installed-apps.js";
import { NodeInternet } from "./adapters/internet/node-internet.js";
import { ShelfToolOfficeActions } from "./adapters/office-actions/shelf-tool-office-actions.js";
import { ShelfToolAccessTool } from "./adapters/office-tools/shelf-tool-access-tool.js";
import { ShelfToolMakingTools } from "./adapters/office-tools/shelf-tool-making-tools.js";
import { ShelfToolReadingTools } from "./adapters/office-tools/shelf-tool-reading-tools.js";
import { PageBridgeOperatedTabs } from "./adapters/page-bridge/page-bridge-operated-tabs.js";
import { PostgresBackgroundRepository } from "./adapters/postgres/postgres-background-repository.js";
import { PostgresRefusedSitesRepository } from "./adapters/postgres/postgres-refused-sites-repository.js";
import { PostgresAccessGivenRepository } from "./adapters/postgres/postgres-access-given-repository.js";
import { PostgresSecretUsesRepository } from "./adapters/postgres/postgres-secret-uses-repository.js";
import { PostgresToolQuestionsRepository } from "./adapters/postgres/postgres-tool-questions-repository.js";
import { PostgresToolTokensRepository } from "./adapters/postgres/postgres-tool-tokens-repository.js";
import { PostgresToolSecretsRepository } from "./adapters/postgres/postgres-tool-secrets-repository.js";
import { PostgresSavedDataRepository } from "./adapters/postgres/postgres-saved-data-repository.js";
import { PostgresShelfToolRepository } from "./adapters/postgres/postgres-shelf-tool-repository.js";
import { PostgresToolCreatesRepository } from "./adapters/postgres/postgres-tool-creates-repository.js";
import { PostgresToolFileChangesRepository } from "./adapters/postgres/postgres-tool-file-changes-repository.js";
import { PostgresToolNotificationsRepository } from "./adapters/postgres/postgres-tool-notifications-repository.js";
import { PostgresToolWorkChangesRepository } from "./adapters/postgres/postgres-tool-work-changes-repository.js";
import { PostgresToolFolderRepository } from "./adapters/postgres/postgres-tool-folder-repository.js";
import { ProjectsOfficeProjects } from "./adapters/projects/projects-office-projects.js";
import { ShelfToolWebEvents } from "./adapters/websocket/shelf-tool-web-events.js";
import { WorkOfficeAlarm } from "./adapters/work/work-office-alarm.js";
import { WorkOfficeAttachments } from "./adapters/work/work-office-attachments.js";
import { WorkOfficeQueue } from "./adapters/work/work-office-queue.js";
import { WorkOfficeCreates } from "./adapters/work/work-office-creates.js";
import { WorkOfficeWork } from "./adapters/work/work-office-work.js";
import { WorkOfficeWorkChanges } from "./adapters/work/work-office-work-changes.js";
import { WorkToolEvents } from "./adapters/work/work-tool-events.js";
import { FetchedFiles } from "./application/fetched-files.js";
import { FileChanges } from "./application/file-changes.js";
import { FolderWriteGate } from "./application/folder-write-gate.js";
import { InstalledAppReads } from "./application/installed-app-reads.js";
import { OfficeReads } from "./application/office-reads.js";
import { OfficeStatsRegistry } from "./application/office-stats-registry.js";
import { RefusedSites } from "./application/refused-sites.js";
import { ToolSecrets } from "./application/tool-secrets.js";
import { RepositoryReads } from "./application/repository-reads.js";
import { ShelfTools } from "./application/shelf-tools.js";
import { ThreadAndAttachmentReads } from "./application/thread-and-attachment-reads.js";
import { ToldCauses } from "./application/told-causes.js";
import { ToolCalls } from "./application/tool-calls.js";
import { ToolCreates } from "./application/tool-creates.js";
import { ToolData } from "./application/tool-data.js";
import { ToolEvents } from "./application/tool-events.js";
import { ToolExamples } from "./application/tool-examples.js";
import { ToolFileCalls } from "./application/tool-file-calls.js";
import { ToolFolderMoves } from "./application/tool-folder-moves.js";
import { ToolFolderViews } from "./application/tool-folder-views.js";
import { ToolFolders } from "./application/tool-folders.js";
import { ToolNotifications } from "./application/tool-notifications.js";
import { ToolPages } from "./application/tool-pages.js";
import { ToolQuestions } from "./application/tool-questions.js";
import { ToolRequests } from "./application/tool-requests.js";
import { ToolRecord } from "./application/tool-record.js";
import { ToolRuns } from "./application/tool-runs.js";
import { ToolScheduleClock } from "./application/tool-schedule-clock.js";
import { ToolTokens } from "./application/tool-tokens.js";
import { ToolWorkChanges } from "./application/tool-work-changes.js";
import { BackgroundContainers } from "./ports/background-containers.js";
import { BackgroundRepository } from "./ports/background-repository.js";
import { ExampleTools } from "./ports/example-tools.js";
import { Internet } from "./ports/internet.js";
import { OfficeAlarm } from "./ports/office-alarm.js";
import { OfficeAttachments } from "./ports/office-attachments.js";
import { OfficeCreates } from "./ports/office-creates.js";
import { OfficeFonts } from "./ports/office-fonts.js";
import { OfficeInstalledApps } from "./ports/office-installed-apps.js";
import { OfficePeople } from "./ports/office-people.js";
import { OfficeQueue } from "./ports/office-queue.js";
import { OfficeProjects, OfficeStats, OfficeWork } from "./ports/office-records.js";
import { OfficeRepositories } from "./ports/office-repositories.js";
import { OfficeThreads } from "./ports/office-threads.js";
import { OfficeWorkChanges } from "./ports/office-work-changes.js";
import { OperatedTabs } from "./ports/operated-tabs.js";
import { RefusedSitesRepository } from "./ports/refused-sites-repository.js";
import { AccessGivenRepository } from "./ports/access-given-repository.js";
import { SecretUsesRepository } from "./ports/secret-uses-repository.js";
import { ToolSecretsRepository } from "./ports/tool-secrets-repository.js";
import { SavedDataRepository } from "./ports/saved-data-repository.js";
import { SessionMakers } from "./ports/session-makers.js";
import { ShelfToolRepository } from "./ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "./ports/tool-creates-repository.js";
import { ToolFileChangesRepository } from "./ports/tool-file-changes-repository.js";
import { ToolFileStore } from "./ports/tool-file-store.js";
import { ToolNotificationsRepository } from "./ports/tool-notifications-repository.js";
import { ToolFolderRepository } from "./ports/tool-folder-repository.js";
import { ToolQuestionsRepository } from "./ports/tool-questions-repository.js";
import { ToolTokensRepository } from "./ports/tool-tokens-repository.js";
import { ToolWorkChangesRepository } from "./ports/tool-work-changes-repository.js";
import { ToolThreads } from "./ports/tool-threads.js";
import { ToolsFolderSetting } from "./ports/tools-folder-setting.js";

export interface ShelfToolsModuleOptions {
  /**
   * Conversations' `SessionThreads`, `ThreadService`, `AllowChanges`, `ThreadCards` and `ShelfToolMentionRegistry`,
   * Page bridge's `SharedTabs`, People's `RoleCards` and the Engine's `OfficeToolRegistry`; for what tools read,
   * Projects' `ProjectService` and Work's `TaskService`, `InitiativeService`, `RoadmapService` and
   * `IdeaService`, with its `StartService`, `QueueService` and `ToolStartHolds` for the Tasks tools start and its `FireAlarmService` for what they create and for their background runs;
   * for the Threads and Attachments they read, Conversations' `WorkThreadReadings` and Work's `AttachmentReadings`;
   * for the people they ask, Conversations' `ToolQuestionThreads` and `ToolDayLimit`;
   * for the repositories they read, GitHub's `GitHubRepositoryReads`; for the apps they read, Installed apps' `InstalledAppsForTools`; for the files tools keep, Files' `KeptFolders`, `ToolsFolder`, `FilesSpaces` and `FilesSpaceCopies`. The composition root registers Stats with `OfficeStatsRegistry`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
  /** The folder of The Office's own fonts, which `office.css` gives every tool. */
  readonly fontsFolder: string;
  /** The folder of the example tools the shelf offers (spec §2.19, "Examples"). */
  readonly examplesFolder: string;
}

@Module({})
export class ShelfToolsModule {
  static register({
    imports,
    fontsFolder,
    examplesFolder,
  }: ShelfToolsModuleOptions): DynamicModule {
    return {
      module: ShelfToolsModule,
      imports: [...imports, ScheduleModule],
      controllers: [
        ShelfToolsController,
        ShelfToolCallsController,
        ShelfToolDataController,
        ShelfToolFilesController,
        ShelfToolOfficeActionsController,
        ShelfToolRecordController,
        ShelfToolsFolderController,
        ToolPagesController,
      ],
      providers: [
        { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
        { provide: SavedDataRepository, useClass: PostgresSavedDataRepository },
        {
          provide: Internet,
          inject: [OfficeAddresses],
          useFactory: ({ publicHostname }: OfficeAddresses) => new NodeInternet({ publicHostname }),
        },
        { provide: SessionMakers, useClass: ConversationsSessionMakers },
        { provide: ToolThreads, useClass: ConversationsToolThreads },
        { provide: OperatedTabs, useClass: PageBridgeOperatedTabs },
        { provide: OfficeProjects, useClass: ProjectsOfficeProjects },
        { provide: OfficeWork, useClass: WorkOfficeWork },
        { provide: OfficeRepositories, useClass: GitHubOfficeRepositories },
        { provide: OfficePeople, useClass: ConversationsOfficePeople },
        { provide: OfficeQueue, useClass: WorkOfficeQueue },
        { provide: OfficeThreads, useClass: ConversationsOfficeThreads },
        { provide: OfficeAttachments, useClass: WorkOfficeAttachments },
        { provide: OfficeInstalledApps, useClass: InstalledAppsOfficeInstalledApps },
        { provide: OfficeCreates, useClass: WorkOfficeCreates },
        { provide: OfficeWorkChanges, useClass: WorkOfficeWorkChanges },
        { provide: ToolWorkChangesRepository, useClass: PostgresToolWorkChangesRepository },
        { provide: ToolCreatesRepository, useClass: PostgresToolCreatesRepository },
        { provide: RefusedSitesRepository, useClass: PostgresRefusedSitesRepository },
        { provide: SecretUsesRepository, useClass: PostgresSecretUsesRepository },
        { provide: AccessGivenRepository, useClass: PostgresAccessGivenRepository },
        { provide: ToolSecretsRepository, useClass: PostgresToolSecretsRepository },
        { provide: ToolFileChangesRepository, useClass: PostgresToolFileChangesRepository },
        { provide: ToolNotificationsRepository, useClass: PostgresToolNotificationsRepository },
        { provide: ToolQuestionsRepository, useClass: PostgresToolQuestionsRepository },
        { provide: ToolTokensRepository, useClass: PostgresToolTokensRepository },
        { provide: ToolFolderRepository, useClass: PostgresToolFolderRepository },
        { provide: ToolFileStore, useClass: FilesSpacesToolFileStore },
        { provide: ToolsFolderSetting, useClass: FilesSpacesToolsFolderSetting },
        { provide: BackgroundRepository, useClass: PostgresBackgroundRepository },
        {
          provide: BackgroundContainers,
          inject: [OfficeDataDirectory],
          useFactory: ({ path }: OfficeDataDirectory) =>
            new DockerBackgroundContainers(officeLabels(instanceIdOf(path))),
        },
        { provide: OfficeAlarm, useClass: WorkOfficeAlarm },
        { provide: OfficeStats, useExisting: OfficeStatsRegistry },
        { provide: OfficeFonts, useFactory: () => new FolderOfficeFonts(fontsFolder) },
        { provide: ExampleTools, useFactory: () => new FolderExampleTools(examplesFolder) },
        FetchedFiles,
        FileChanges,
        FilesSpacesEvents,
        FolderWriteGate,
        InstalledAppReads,
        OfficeReads,
        OfficeStatsRegistry,
        OpenTools,
        RefusedSites,
        ToolSecrets,
        RepositoryReads,
        ShelfToolAccessTool,
        ShelfToolMakingTools,
        ShelfToolMentions,
        ShelfToolOfficeActions,
        ShelfToolReadingTools,
        ShelfTools,
        ShelfToolWebEvents,
        ThreadAndAttachmentReads,
        ToldCauses,
        ToolCalls,
        ToolCreates,
        ToolData,
        ToolEvents,
        ToolExamples,
        ToolFileCalls,
        ToolFolderMoves,
        ToolFolders,
        ToolFolderViews,
        ToolNotifications,
        ToolPages,
        ToolQuestionEvents,
        ToolQuestions,
        ToolRequests,
        ToolRecord,
        ToolRuns,
        ToolScheduleClock,
        ToolTokens,
        ToolWorkChanges,
        UsersOwnTab,
        WorkToolEvents,
      ],
      exports: [
        OfficeStatsRegistry,
        ShelfTools,
        ToolCreates,
        ToolQuestions,
        ToolRequests,
        ToolRuns,
        ToolScheduleClock,
      ],
    };
  }
}
