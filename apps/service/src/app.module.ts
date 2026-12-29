import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Module, type DynamicModule } from "@nestjs/common";
import { ActionRuns, ActionsModule } from "./modules/actions/index.js";
import { ActivityModule } from "./modules/activity/index.js";
import {
  ActivitySessions,
  ConsultationsOnTasks,
  ContextPolicySettingsService,
  ConversationsModule,
  DecisionService,
  ProposalService,
  SessionThreads,
  StageDecisions,
  TaskDecisionTimes,
  StageThreadMessages,
  StageThreads,
  TaskTokens,
  ThreadCards,
  ThreadRunner,
  ThreadsAtWork,
  WaitingOnTheUser,
  WorkThreads,
} from "./modules/conversations/index.js";
import {
  DayUsage,
  EngineAccountsModule,
  EngineModule,
  ModelPrices,
  UsageWindowSamples,
  UsageWindowsNow,
  UsageWindowState,
} from "./modules/engine/index.js";
import { ExperimentsModule } from "./modules/experiments/index.js";
import { FilesModule, FilesSpacesHealthReadings } from "./modules/files/index.js";
import { GitHubAccess, GitHubModule } from "./modules/github/index.js";
import {
  DayFigures,
  DayFiguresModule,
  DayTokenHistory,
  NotificationsModule,
} from "./modules/notifications/index.js";
import {
  EngineCascade,
  EngineCascadeModule,
  PeopleModule,
  PipelineRoleCapabilityChecks,
  RoleCards,
} from "./modules/people/index.js";
import {
  AlarmResumes,
  PipelineLibrary,
  PipelineLibraryModule,
  PipelinesModule,
  RunningStageRuns,
  StageRunEngines,
  StageRunsRunningNow,
  TaskStagesService,
  StageResultWords,
  StageRunTotals,
  StandInChoices,
  TaskGateRuns,
  UnfinishedStageRuns,
  UsageHistory,
  UsageHistoryModule,
} from "./modules/pipelines/index.js";
import {
  BaseCheckouts,
  BranchDeletions,
  BranchPublicationChecks,
  CiRunWatch,
  EngineLevelsChecks,
  EnvironmentChecks,
  GitStates,
  GitStateOperations,
  InitiativeBranches,
  ProjectRecords,
  ProjectService,
  ProjectsFromRepositories,
  ProjectsModule,
  CiFailures,
  PullRequestRecords,
  TaskWorktrees,
} from "./modules/projects/index.js";
import { InstalledAppsModule } from "./modules/installed-apps/index.js";
import {
  ShelfTools,
  ShelfToolsModule,
  ToolRequests,
  ToolRuns,
} from "./modules/shelf-tools/index.js";
import { McpServerOfficeActionsModule, McpServersModule } from "./modules/mcp-servers/index.js";
import { DevicesModule, OpenDevices } from "./modules/devices/index.js";
import { PageBridgeModule, SharedTabs } from "./modules/page-bridge/index.js";
import {
  RunEnvironmentDefinitions,
  RunEnvironmentsModule,
} from "./modules/run-environments/index.js";
import { OfficeUpdates, OfficeUpdatesModule } from "./modules/office-updates/index.js";
import { PromptTemplatesModule } from "./modules/prompt-templates/index.js";
import { RoutinesModule } from "./modules/routines/index.js";
import { SkillLibrary, SkillsModule } from "./modules/skills/index.js";
import { GrafanaStatsSource, StatsModule } from "./modules/telemetry/index.js";
import { TestInstances, TestInstancesModule } from "./modules/test-instances/index.js";
import {
  CookieSignedInRequests,
  GitHubIdentityProvider,
  GoogleIdentityProvider,
  OpenIdConnectIdentityProvider,
  Users,
  UsersModule,
} from "./modules/users/index.js";
import {
  AttachmentContentsOfWork,
  ConversationsThreadTurns,
  FileJudgements,
  ThreadWorkPlaces,
  ThreadWorktrees,
  FireAlarmService,
  DoneTaskEstimates,
  InitiativeService,
  OffBoardTaskReader,
  WaitService,
  OfficeLimits,
  QueueService,
  RoutineCapParks,
  StageScreenshots,
  TaskRecords,
  TaskService,
  TaskTimelineTimes,
  WorkEngineLevels,
  WorkEngineLevelsModule,
  WorkModule,
} from "./modules/work/index.js";
import {
  GitHubUserTokenModule,
  OfficeIdentityHttpModule,
} from "./modules/office-identity/index.js";
import { WorkstationFigureModule } from "./modules/workstation/index.js";
import { ProjectSpacesRegistration } from "./project-spaces-registration.js";
import { BriefFilesSpacesRegistration } from "./brief-files-spaces-registration.js";
import { BriefAndroidEmulatorsRegistration } from "./brief-android-emulators-registration.js";
import { BriefInstalledAppsRegistration } from "./brief-installed-apps-registration.js";
import { FilesSpaceOutputMasksRegistration } from "./files-space-output-masks-registration.js";
import { ShelfToolStatsRegistration } from "./shelf-tool-stats-registration.js";
import { FilesSpaceWorkRegistration } from "./files-space-work-registration.js";
import type { OfficeConfig } from "./platform/config/office-config.js";
import { DatabaseModule } from "./platform/database/database.module.js";
import { EarlierRecordsModule } from "./platform/earlier-records/earlier-records.module.js";
import { KnowledgeBaseModule } from "./platform/knowledge-base/knowledge-base.module.js";
import { EventsModule } from "./platform/events/events.module.js";
import { HealthModule } from "./platform/health/health.module.js";
import { OfficeReachModule } from "./platform/office-reach/office-reach.module.js";
import { OfficeTestInstanceModule } from "./platform/test-instance/office-test-instance.module.js";
import { RequestAccessModule } from "./platform/http/request-access.module.js";
import { OfficeDataModule } from "./platform/office-data/office-data.module.js";
import { SystemHealthRecorder } from "./platform/system-health/system-health-recorder.js";
import { SystemHealthModule } from "./platform/system-health/system-health.module.js";
import { SystemHealthMetricsModule } from "./platform/telemetry/system-health-metrics.module.js";
import { TelemetrySettingModule } from "./platform/telemetry/telemetry-setting.module.js";
import { TelemetryModule } from "./platform/telemetry/telemetry.module.js";
import { WebAppModule, type WebAppOptions } from "./platform/web-app/web-app.module.js";
import { EventStream } from "./platform/websocket/event-stream.js";
import { EventStreamModule } from "./platform/websocket/event-stream.module.js";

// The Office's own git checkout, from this file in apps/service/src/ or dist/.
const OFFICE_CHECKOUT = fileURLToPath(new URL("../../../", import.meta.url));

@Module({})
export class AppModule {
  static register(
    config: OfficeConfig,
    webApp: WebAppOptions,
    officeCheckout: string = OFFICE_CHECKOUT,
  ): DynamicModule {
    // One instance, so every token read goes through the same sign-in changes and refreshes once.
    const github = GitHubModule.register({ web: config.gitHub.webUrl, api: config.gitHub.apiUrl });
    // One instance, so the guard and the sign-in pages share the same signed-in devices and trips.
    const users = UsersModule.register({
      imports: [github],
      identityProviders: [
        GitHubIdentityProvider,
        GoogleIdentityProvider,
        OpenIdConnectIdentityProvider,
      ],
      skipSetupBasics: config.skipSetupBasics ?? false,
    });
    // One instance, so every git change on a repository goes through the same locks. The
    // git-state operations' records name their users through Users.
    const projects = ProjectsModule.register({
      imports: [PipelineLibraryModule, github, users],
      knownPipelines: PipelineLibrary,
      userNames: Users,
    });
    const engineCascade = EngineCascadeModule.register({
      imports: [projects, PipelineLibraryModule, WorkEngineLevelsModule],
      knownProjectLevels: ProjectService,
      knownWorkLevels: WorkEngineLevels,
      projectLevelsSaves: EngineLevelsChecks,
    });
    const conversations = ConversationsModule.register({
      imports: [projects, engineCascade],
      projectBases: BaseCheckouts,
      projectOutputMasks: ProjectService,
      projectRecords: ProjectRecords,
    });
    const work = WorkModule.register({
      imports: [
        projects,
        conversations,
        engineCascade,
        PeopleModule,
        PipelineLibraryModule,
        UsageHistoryModule,
        DayFiguresModule,
      ],
      knownProjects: ProjectService,
      newProjects: ProjectsFromRepositories,
      projectWorktrees: TaskWorktrees,
      taskPullRequests: PullRequestRecords,
      taskCiFailures: CiFailures,
      projectInitiativeBranches: InitiativeBranches,
      projectBranchPublications: BranchPublicationChecks,
      projectBranchDeletions: BranchDeletions,
      projectGitStates: GitStates,
      projectGitStateOperations: GitStateOperations,
      knownPeople: RoleCards,
      knownEngineCascade: EngineCascade,
      knownPipelines: PipelineLibrary,
      sessionPeople: SessionThreads,
      ideaCards: ThreadCards,
      sessionTasks: SessionThreads,
      sessionInitiatives: SessionThreads,
      taskThreads: WorkThreads,
      initiativeThreads: WorkThreads,
      threadTurns: ConversationsThreadTurns,
      taskDecisions: DecisionService,
      proposalDrafts: ProposalService,
      usageHistory: UsageHistory,
      stageResults: StageResultWords,
      taskStageRunsNow: UnfinishedStageRuns,
      taskGates: TaskGateRuns,
      modelPrices: ModelPrices,
      accountWindows: UsageWindowState,
      accountWindowRatios: UsageWindowSamples,
      dayUsage: DayUsage,
      dayOutcomes: DayFigures,
      taskTokens: TaskTokens,
    });
    // Work's Tasks tell the startup sweep which run environments to keep; a Project's Run
    // environment setting is kept by Projects, and its set-up Task by Work. The release carries
    // the device helper's build where a checkout's `npm run build:device-helper` writes it. A
    // person's name and title, which a set-up records, come from People's Role cards.
    const runEnvironments = RunEnvironmentsModule.register({
      imports: [work, projects, PeopleModule],
      knownTasks: TaskService,
      knownPeople: RoleCards,
      deviceHelperSource: join(officeCheckout, "tools", "device-helper", "dist"),
    });
    const pipelines = PipelinesModule.register({
      imports: [work, PeopleModule, engineCascade, conversations, projects, runEnvironments],
      startedTasks: TaskService,
      taskRecords: TaskRecords,
      knownPeople: RoleCards,
      projectDefaults: ProjectService,
      stageThreads: StageThreads,
      stageThreadMessages: StageThreadMessages,
      stageDecisions: StageDecisions,
      taskGit: TaskWorktrees,
      taskCommands: TaskWorktrees,
      taskPublishing: TaskWorktrees,
      taskScreenshots: StageScreenshots,
      taskUsage: TaskTokens,
      stageContextLimitDefaults: ContextPolicySettingsService,
      taskThreadSessions: ThreadRunner,
      sessionPeople: SessionThreads,
      stageRoleEngines: PipelineRoleCapabilityChecks,
      roleEngineCascade: EngineCascade,
      routineCaps: RoutineCapParks,
      runEnvironmentDefinitions: RunEnvironmentDefinitions,
      taskConsultations: ConsultationsOnTasks,
      pipelineInitiatives: InitiativeService,
      timelineTimes: TaskTimelineTimes,
      timelineDecisions: TaskDecisionTimes,
    });
    // One instance, so Now and Settings › Updates read the same update found.
    const officeUpdates = OfficeUpdatesModule.register({
      checkout: officeCheckout,
      updateFolder: config.officeUpdateFolder,
      install: config.officeInstall,
      officeDataDirectory: config.officeDataDirectory,
      gitHubApiUrl: config.gitHub.apiUrl,
    });
    // The tabs users share with a Thread, from Conversations' Threads and People's Authority.
    const pageBridge = PageBridgeModule.register({ imports: [conversations, PeopleModule] });
    // The Files spaces: Projects' folders, which no local-disk Files space may touch, Work's
    // judgement of a file's kind, as an Attachment's, and Conversations' sessions, whose person and
    // work an Agent's change records.
    const files = FilesModule.register({
      imports: [projects, work, conversations, PeopleModule],
      projectFolders: ProjectService,
      projectNames: ProjectService,
      fileKinds: FileJudgements,
      sessionPeople: SessionThreads,
      workPlaces: ThreadWorkPlaces,
      workWorktrees: ThreadWorktrees,
      attachmentContents: AttachmentContentsOfWork,
      roleAuthorities: RoleCards,
    });
    // The Installed apps: Projects' names and Secret variables' masks, Work's fire alarm, and the
    // chats that propose their commands, with who onboards Projects.
    const installedApps = InstalledAppsModule.register({
      imports: [projects, work, conversations, PeopleModule, EngineModule],
    });
    // The Tool shelf: Conversations' sessions, Threads and cards, the tabs an Agent operates, and the
    // Role cards that give Web, for what tools read, Projects, Work, GitHub and the
    // Installed apps, and for the folders tools keep files in, the Files spaces.
    const shelfTools = ShelfToolsModule.register({
      imports: [
        conversations,
        pageBridge,
        PeopleModule,
        EngineModule,
        projects,
        work,
        github,
        files,
        installedApps,
      ],
      fontsFolder: join(officeCheckout, "design-system", "assets", "fonts"),
      examplesFolder: join(officeCheckout, "apps", "service", "shelf-tool-examples"),
    });
    // One instance, so Stats reads the same day figures Now counts.
    const notifications = NotificationsModule.register({
      imports: [
        work,
        conversations,
        pipelines,
        PeopleModule,
        EngineModule,
        projects,
        SkillsModule,
        shelfTools,
        officeUpdates,
        users,
      ],
      officeTasks: TaskService,
      officeInitiatives: InitiativeService,
      taskStageProgress: TaskStagesService,
      deskLimit: OfficeLimits,
      startQueue: QueueService,
      knownPeople: RoleCards,
      accountUsage: UsageWindowState,
      officeStatusCards: ThreadCards,
      officeFireAlarm: FireAlarmService,
      resumePlans: AlarmResumes,
      standInChoicesWaiting: StandInChoices,
      toolVersionsWaiting: ShelfTools,
      toolRequestsWaiting: ToolRequests,
      toolsOnShelf: ShelfTools,
      pullRequestsWaiting: PullRequestRecords,
      skillUpdatesFound: SkillLibrary,
      officeUpdateAvailable: OfficeUpdates,
      waitingInConversations: WaitingOnTheUser,
      officeUsers: Users,
      officeOffBoardTasks: OffBoardTaskReader,
      readyAfterWaits: WaitService,
    });
    // Work's Tasks and the run environments their devices are relayed into.
    const devices = DevicesModule.register({
      imports: [work, projects, runEnvironments, conversations],
      sessionPeople: SessionThreads,
      androidEmulators: {
        officePort: config.port,
        officeInContainer: config.officeInstall === "container",
        namedSdkFolders: config.androidSdkFolders ?? [],
      },
    });
    // Initiatives' branches from Work, test targets and checkouts from Projects, Hosted instances
    // and install environments from Run environments, which take no run environment slot, and the
    // Project devices an Install on a device holds from Devices.
    const testInstances = TestInstancesModule.register({
      imports: [work, projects, runEnvironments, devices, conversations],
      officePort: config.port,
      officeHost: config.host,
      sessionPeople: SessionThreads,
    });
    // Action runs: Projects' Actions, checkouts and code host, Run environments' command runs,
    // Test instances' launches, Devices' Project devices held by a run and Work's Tasks,
    // Initiatives and fire alarm.
    const actions = ActionsModule.register({
      imports: [work, projects, runEnvironments, testInstances, devices],
    });
    // Routines: Projects' commands, default Pipelines and Tasks' branches, the Pipelines' Stages with
    // who works them and on which engine there, Work's Tasks and caps, and Conversations' sessions
    // and Brief.
    const routines = RoutinesModule.register({
      imports: [
        projects,
        work,
        conversations,
        engineCascade,
        PeopleModule,
        PipelineLibraryModule,
        EngineModule,
      ],
    });
    // Experiments: Projects' commands, committed files and worktrees, Work's fire alarm, the startup
    // sweep of the run environments, which keeps theirs, who makes the tries and on which engine,
    // its use from Work, Conversations' own-work check and the tries' Thread, their Prompt templates,
    // and Engine's refusal of the final checks' data.
    const experiments = ExperimentsModule.register({
      imports: [
        projects,
        work,
        runEnvironments,
        conversations,
        engineCascade,
        PeopleModule,
        EngineModule,
        PromptTemplatesModule,
      ],
    });
    return {
      module: AppModule,
      imports: [
        actions,
        ActivityModule.register({
          imports: [
            work,
            pipelines,
            conversations,
            testInstances,
            actions,
            projects,
            devices,
            shelfTools,
          ],
          tasks: TaskService,
          initiatives: InitiativeService,
          sessions: ActivitySessions,
          stages: TaskStagesService,
          decisions: DecisionService,
          offBoardTasks: OffBoardTaskReader,
          testInstances: TestInstances,
          actionRuns: ActionRuns,
          backgroundRuns: ToolRuns,
          ciRuns: CiRunWatch,
          environmentChecks: EnvironmentChecks,
          devices: OpenDevices,
        }),
        conversations,
        DatabaseModule.forRoot({ url: config.databaseUrl }),
        devices,
        EarlierRecordsModule,
        EngineAccountsModule,
        engineCascade,
        EngineModule,
        EventsModule,
        experiments,
        EventStreamModule,
        files,
        github,
        KnowledgeBaseModule,
        GitHubUserTokenModule.register({ imports: [github], gitHubUserToken: GitHubAccess }),
        HealthModule,
        installedApps,
        McpServersModule,
        McpServerOfficeActionsModule,
        OfficeDataModule.forRoot(config.officeDataDirectory),
        OfficeTestInstanceModule.forRoot(config.testInstance ?? false),
        OfficeReachModule.forRoot(config.port, config.databaseUrl),
        OfficeIdentityHttpModule,
        officeUpdates,
        notifications,
        pageBridge,
        PeopleModule,
        pipelines,
        projects,
        PromptTemplatesModule,
        RequestAccessModule.register({
          publicAddress: config.publicAddress,
          imports: [users],
          signedInRequests: CookieSignedInRequests,
        }),
        routines,
        shelfTools,
        runEnvironments,
        SkillsModule,
        StatsModule.register({
          imports: [
            notifications,
            EngineModule,
            PipelineLibraryModule,
            UsageHistoryModule,
            work,
            projects,
            conversations,
            pipelines,
            files,
          ],
          dayTokens: DayTokenHistory,
          engineWindows: UsageWindowsNow,
          stageRunTotals: StageRunTotals,
          runningStageRuns: RunningStageRuns,
          stageRunEngines: StageRunEngines,
          officeTasks: TaskService,
          taskEstimates: DoneTaskEstimates,
          pipelineNames: PipelineLibrary,
          officeInitiatives: InitiativeService,
          projectNames: ProjectService,
          healthReadings: SystemHealthRecorder,
          sessionsRunning: ThreadsAtWork,
          stageRunsRunning: StageRunsRunningNow,
          browserConnections: EventStream,
          filesSpacesHealth: FilesSpacesHealthReadings,
          statsSource: GrafanaStatsSource,
        }),
        SystemHealthModule,
        SystemHealthMetricsModule,
        TelemetryModule,
        TelemetrySettingModule,
        testInstances,
        users,
        // Registering the GitHub App posts its manifest from the page to GitHub's website.
        WebAppModule.register({
          ...webApp,
          formTargets: [new URL(config.gitHub.webUrl).origin],
          pageScriptAllowance: { imports: [pageBridge], provider: SharedTabs },
        }),
        work,
        WorkstationFigureModule,
      ],
      // Projects reads the Project spaces Files keeps through a port of its own; Work and
      // Conversations read files and folders, and Conversations the credentials it hides and the
      // Installed apps and Android emulators its Brief names, through registries of their own.
      providers: [
        ProjectSpacesRegistration,
        BriefFilesSpacesRegistration,
        BriefInstalledAppsRegistration,
        BriefAndroidEmulatorsRegistration,
        FilesSpaceOutputMasksRegistration,
        FilesSpaceWorkRegistration,
        ShelfToolStatsRegistration,
      ],
    };
  }
}
