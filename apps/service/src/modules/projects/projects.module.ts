import {
  Module,
  RequestMethod,
  type DynamicModule,
  type MiddlewareConsumer,
  type ModuleMetadata,
  type NestModule,
  type Type,
} from "@nestjs/common";
import { IMAGE_UPLOAD_BYTES } from "@the-office/contracts";
import { GitIdentityModule } from "../office-identity/index.js";
import { ExternalCallsModule } from "../../platform/external-calls/external-calls.module.js";
import { uploadBody } from "../../platform/http/upload-body.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { ImageFolder } from "../../platform/images/image-folder.js";
import { OfficeDataDirectory } from "../../platform/office-data/office-data-directory.js";
import { OfficeTestInstance } from "../../platform/test-instance/office-test-instance.js";
import { EngineModule } from "../engine/index.js";
import { BusyWorkModule } from "../busy-work/index.js";
import { McpServersModule } from "../mcp-servers/index.js";
import { SkillsModule } from "../skills/index.js";
import { ProjectGitStateOfficeActions } from "./adapters/office-actions/project-git-state-office-actions.js";
import { ProjectOfficeActions } from "./adapters/office-actions/project-office-actions.js";
import { ProjectOfficeTools } from "./adapters/office-tools/project-office-tools.js";
import { CommandLineGit } from "./adapters/git/command-line-git.js";
import { RepositoryLocks } from "./adapters/git/repository-locks.js";
import { GitHubCodeHost } from "./adapters/github/github-code-host.js";
import { RepositoryFilesController } from "./adapters/http/repository-files.controller.js";
import { CiRunsController } from "./adapters/http/ci-runs.controller.js";
import { IssuesController } from "./adapters/http/issues.controller.js";
import { EnvironmentChecksController } from "./adapters/http/environment-checks.controller.js";
import { WorkstationCommandsController } from "./adapters/http/workstation-commands.controller.js";
import { GitStateOperationsController } from "./adapters/http/git-state-operations.controller.js";
import { ProjectImagesController } from "./adapters/http/project-images.controller.js";
import { ProjectOfficeActionsController } from "./adapters/http/project-office-actions.controller.js";
import { ProjectServerValuesController } from "./adapters/http/project-server-values.controller.js";
import { ProjectTestTargetsController } from "./adapters/http/project-test-targets.controller.js";
import { ProjectActionsController } from "./adapters/http/project-actions.controller.js";
import { ProjectSettingChangesController } from "./adapters/http/project-setting-changes.controller.js";
import { ProjectsController } from "./adapters/http/projects.controller.js";
import { ProjectResponder } from "./adapters/http/project-responder.js";
import { PullRequestsController } from "./adapters/http/pull-requests.controller.js";
import { RepositoryClonesController } from "./adapters/http/repository-clones.controller.js";
import { TaskChangesController } from "./adapters/http/task-changes.controller.js";
import { PostgresIssueLinkRepository } from "./adapters/postgres/postgres-issue-link-repository.js";
import { PostgresEnvironmentCheckRepository } from "./adapters/postgres/postgres-environment-check-repository.js";
import { PostgresGitStateOperationRepository } from "./adapters/postgres/postgres-git-state-operation-repository.js";
import { PostgresWorkstationCommandRunRepository } from "./adapters/postgres/postgres-workstation-command-run-repository.js";
import { PostgresProjectRepository } from "./adapters/postgres/postgres-project-repository.js";
import { PostgresPullRequestRepository } from "./adapters/postgres/postgres-pull-request-repository.js";
import { PostgresTestTargetRepository } from "./adapters/postgres/postgres-test-target-repository.js";
import { PostgresActionRepository } from "./adapters/postgres/postgres-action-repository.js";
import { PostgresProjectSettingChangeRepository } from "./adapters/postgres/postgres-project-setting-change-repository.js";
import { ShellCommandRunner } from "./adapters/shell/shell-command-runner.js";
import { CiRunWebEvents } from "./adapters/websocket/ci-run-web-events.js";
import { IssueWebEvents } from "./adapters/websocket/issue-web-events.js";
import { ProjectWebEvents } from "./adapters/websocket/project-web-events.js";
import { PullRequestWebEvents } from "./adapters/websocket/pull-request-web-events.js";
import { RepositoryFiles } from "./application/repository-files.js";
import { BaseCheckouts } from "./application/base-checkouts.js";
import { CiRunWatch } from "./application/ci-run-watch.js";
import { CodeHosts } from "./application/code-hosts.js";
import { ManualWorkflows } from "./application/manual-workflows.js";
import { ActionLastRuns } from "./application/action-last-runs.js";
import { ExperimentWorktrees } from "./application/experiment-worktrees.js";
import { FinalCheckCheckouts } from "./application/final-check-checkouts.js";
import { ActionRunCheckouts } from "./application/action-run-checkouts.js";
import { SharedCacheFillSources } from "./application/shared-cache-fill-sources.js";
import { ActionRunSettings } from "./application/action-run-settings.js";
import { ActionWorkflows } from "./application/action-workflows.js";
import { CommitPages } from "./application/commit-pages.js";
import { WorkflowStarts } from "./application/workflow-starts.js";
import { ProjectFeatures } from "./application/project-features.js";
import { ProjectRecords } from "./application/project-records.js";
import { ProjectDeviceLines } from "./application/project-device-lines.js";
import { InstalledAndroidVersions } from "./application/installed-android-versions.js";
import { CommittedFiles } from "./application/committed-files.js";
import { EngineLevelsChecks } from "./application/engine-levels-checks.js";
import { FirstCommits } from "./application/first-commits.js";
import { RunEnvironmentSetUpRegistry } from "./application/run-environment-set-up-registry.js";
import { ProjectSpaceRegistry } from "./application/project-space-registry.js";
import { ProjectSpaceSource } from "./ports/project-space-source.js";
import { SessionPeople } from "./application/session-people.js";
import { RunEnvironmentSwitchRegistry } from "./application/run-environment-switch-registry.js";
import { DevcontainerServices } from "./application/devcontainer-services.js";
import { TestTargets } from "./application/test-targets.js";
import { ProjectActions } from "./application/project-actions.js";
import { TestInstanceCheckouts } from "./application/test-instance-checkouts.js";
import { PairingDefinitionExports } from "./application/pairing-definition-exports.js";
import { TestTargetsChatRepository } from "./ports/test-targets-chat-repository.js";
import { TestTargetRepository } from "./ports/test-target-repository.js";
import { ActionRepository } from "./ports/action-repository.js";
import { ProjectSettingChangeRepository } from "./ports/project-setting-change-repository.js";
import { ProjectSettingChanges } from "./application/project-setting-changes.js";
import { TaskCommandRunner } from "./application/task-command-runner.js";
import { TaskRunEnvironments } from "./application/task-run-environments.js";
import { EnvironmentChecks } from "./application/environment-checks.js";
import { WorkstationCommands } from "./application/workstation-commands.js";
import { InitiativeBranches } from "./application/initiative-branches.js";
import { BranchPublicationChecks } from "./application/branch-publication-checks.js";
import { BranchDeletions } from "./application/branch-deletions.js";
import { GitStates } from "./application/git-states.js";
import { GitStateOperations } from "./application/git-state-operations.js";
import { LocalRepositories } from "./application/local-repositories.js";
import { RepositoriesByUrl } from "./application/repositories-by-url.js";
import { ProjectChecks } from "./application/project-checks.js";
import { ProjectCommandRunner } from "./application/project-command-runner.js";
import { ProjectImages } from "./application/project-images.js";
import { ProjectRemotes } from "./application/project-remotes.js";
import { ProjectLevelMoves } from "./application/project-level-moves.js";
import { ProjectRoutineLines } from "./application/project-routine-lines.js";
import { ProjectService } from "./application/project-service.js";
import { ProjectsFromRepositories } from "./application/projects-from-repositories.js";
import { RepositoryClones } from "./application/repository-clones.js";
import { BranchPublishing } from "./application/branch-publishing.js";
import { Publishing } from "./application/publishing.js";
import { PublishSteps } from "./application/publish-steps.js";
import { TargetBranchCheckouts } from "./application/target-branch-checkouts.js";
import { PullRequestActions } from "./application/pull-request-actions.js";
import { PullRequestRecords } from "./application/pull-request-records.js";
import { PullRequestWatch } from "./application/pull-request-watch.js";
import { BranchUpdates } from "./application/branch-updates.js";
import { Resolving } from "./application/resolving.js";
import { ScriptCommands } from "./application/script-commands.js";
import { AgentCommands } from "./application/agent-commands.js";
import { IssueFixes } from "./application/issue-fixes.js";
import { IssueImport } from "./application/issue-import.js";
import { IssueTasks } from "./application/issue-tasks.js";
import { CiFailureFixes } from "./application/ci-failure-fixes.js";
import { CiFailureOpenings } from "./application/ci-failure-openings.js";
import { CiFailureTasks } from "./application/ci-failure-tasks.js";
import { CiFailureWatch } from "./application/ci-failure-watch.js";
import { CiFailures } from "./application/ci-failures.js";
import { FetchedCommits } from "./application/fetched-commits.js";
import { CiFailuresController } from "./adapters/http/ci-failures.controller.js";
import { PostgresCiFailureRepository } from "./adapters/postgres/postgres-ci-failure-repository.js";
import { CiFailureRepository } from "./ports/ci-failure-repository.js";
import { IssueWatch } from "./application/issue-watch.js";
import { IssueWriteBack } from "./application/issue-write-back.js";
import { IssueWriteBacks } from "./application/issue-write-backs.js";
import { ExternalCallProjects } from "./application/external-call-projects.js";
import { ProjectIssueHosts } from "./application/project-issue-hosts.js";
import { TaskBases } from "./application/task-bases.js";
import { TestTargetsChats } from "./application/test-targets-chats.js";
import { TestTargetsChatThreads } from "./application/test-targets-chat-threads.js";
import { TestTargetsSetUpTasks } from "./application/test-targets-set-up-tasks.js";
import { PostgresTestTargetsChatRepository } from "./adapters/postgres/postgres-test-targets-chat-repository.js";
import { TestTargetsChatsController } from "./adapters/http/test-targets-chats.controller.js";
import { TaskWorktrees } from "./application/task-worktrees.js";
import { Worktrees } from "./application/worktrees.js";
import { CommandRunner } from "./ports/command-runner.js";
import { EnvironmentCheckRepository } from "./ports/environment-check-repository.js";
import { GitStateOperationRepository } from "./ports/git-state-operation-repository.js";
import { WorkstationCommandRunRepository } from "./ports/workstation-command-run-repository.js";
import { IssueLinkRepository } from "./ports/issue-link-repository.js";
import { Git } from "./ports/git.js";
import { KnownPipelines } from "./ports/known-pipelines.js";
import { UserNames } from "./ports/user-names.js";
import { ProjectImageFiles } from "./ports/project-image-files.js";
import { ProjectRepository } from "./ports/project-repository.js";
import { PullRequestRepository } from "./ports/pull-request-repository.js";

export interface ProjectsModuleOptions {
  /**
   * The modules that provide `knownPipelines`, and the github module, whose one instance opens
   * and reads pull requests (`GitHubPullRequests`).
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
  readonly knownPipelines: Type<KnownPipelines>;
  /** The users' names, which the git-state operations' records keep by id: Users. */
  readonly userNames: Type<UserNames>;
}

@Module({})
export class ProjectsModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(uploadBody(IMAGE_UPLOAD_BYTES))
      .forRoutes({ path: "projects/:id/images/:image/:palette", method: RequestMethod.POST });
  }

  static register({ imports, knownPipelines, userNames }: ProjectsModuleOptions): DynamicModule {
    return {
      module: ProjectsModule,
      // The Project page lists the repository's own skills through the Skills module and keeps its
      // Server values through the MCP servers module; chats read the Projects through an Office
      // tool on the Engine's registry, which carries Projects' Office actions too.
      imports: [
        ...imports,
        GitIdentityModule,
        ExternalCallsModule,
        SkillsModule,
        McpServersModule,
        EngineModule,
        BusyWorkModule,
        ScheduleModule,
      ],
      controllers: [
        ProjectsController,
        ProjectImagesController,
        ProjectServerValuesController,
        ProjectTestTargetsController,
        ProjectActionsController,
        ProjectSettingChangesController,
        TestTargetsChatsController,
        EnvironmentChecksController,
        WorkstationCommandsController,
        GitStateOperationsController,
        TaskChangesController,
        RepositoryFilesController,
        RepositoryClonesController,
        PullRequestsController,
        CiRunsController,
        CiFailuresController,
        IssuesController,
        ProjectOfficeActionsController,
      ],
      providers: [
        { provide: ProjectRepository, useClass: PostgresProjectRepository },
        { provide: EnvironmentCheckRepository, useClass: PostgresEnvironmentCheckRepository },
        {
          provide: WorkstationCommandRunRepository,
          useClass: PostgresWorkstationCommandRunRepository,
        },
        { provide: GitStateOperationRepository, useClass: PostgresGitStateOperationRepository },
        {
          provide: ProjectImageFiles,
          inject: [OfficeDataDirectory],
          useFactory: (officeData: OfficeDataDirectory) =>
            new ImageFolder(officeData.folder("project-images")),
        },
        { provide: Git, useClass: CommandLineGit },
        RepositoryLocks,
        { provide: PullRequestRepository, useClass: PostgresPullRequestRepository },
        { provide: IssueLinkRepository, useClass: PostgresIssueLinkRepository },
        { provide: CiFailureRepository, useClass: PostgresCiFailureRepository },
        { provide: TestTargetRepository, useClass: PostgresTestTargetRepository },
        { provide: ActionRepository, useClass: PostgresActionRepository },
        {
          provide: ProjectSettingChangeRepository,
          useClass: PostgresProjectSettingChangeRepository,
        },
        { provide: TestTargetsChatRepository, useClass: PostgresTestTargetsChatRepository },
        GitHubCodeHost,
        // Each remote's pull requests and CI runs go to the first host that reaches its URL; another host,
        // such as GitLab, is one more adapter of `CodeHost` in this list.
        {
          provide: CodeHosts,
          inject: [GitHubCodeHost, { token: OfficeTestInstance, optional: true }],
          useFactory: (gitHub: GitHubCodeHost, testInstance: OfficeTestInstance | undefined) =>
            new CodeHosts([gitHub], testInstance),
        },
        PullRequestWatch,
        CiRunWatch,
        CiFailureTasks,
        FetchedCommits,
        CiFailureFixes,
        CiFailureOpenings,
        CiFailureWatch,
        CiFailures,
        ManualWorkflows,
        WorkflowStarts,
        ActionWorkflows,
        CommitPages,
        ActionRunSettings,
        ActionRunCheckouts,
        SharedCacheFillSources,
        ExperimentWorktrees,
        FinalCheckCheckouts,
        ActionLastRuns,
        ProjectRoutineLines,
        PullRequestActions,
        { provide: CommandRunner, useClass: ShellCommandRunner },
        ProjectCommandRunner,
        TaskRunEnvironments,
        TaskCommandRunner,
        { provide: KnownPipelines, useExisting: knownPipelines },
        { provide: UserNames, useExisting: userNames },
        EnvironmentChecks,
        WorkstationCommands,
        RepositoryClones,
        ProjectChecks,
        FirstCommits,
        EngineLevelsChecks,
        RunEnvironmentSetUpRegistry,
        ProjectSpaceRegistry,
        { provide: ProjectSpaceSource, useExisting: ProjectSpaceRegistry },
        SessionPeople,
        RunEnvironmentSwitchRegistry,
        DevcontainerServices,
        TestTargets,
        ProjectActions,
        ProjectSettingChanges,
        TestTargetsChats,
        TestTargetsChatThreads,
        TestTargetsSetUpTasks,
        TestInstanceCheckouts,
        PairingDefinitionExports,
        LocalRepositories,
        RepositoriesByUrl,
        ProjectService,
        ProjectFeatures,
        ProjectImages,
        ProjectLevelMoves,
        ProjectsFromRepositories,
        ProjectRemotes,
        Worktrees,
        TaskBases,
        IssueTasks,
        ProjectIssueHosts,
        ExternalCallProjects,
        IssueImport,
        IssueFixes,
        IssueWriteBacks,
        { provide: IssueWriteBack, useExisting: IssueWriteBacks },
        IssueWatch,
        IssueWebEvents,
        ScriptCommands,
        AgentCommands,
        PublishSteps,
        TargetBranchCheckouts,
        BranchPublishing,
        Publishing,
        Resolving,
        BranchUpdates,
        TaskWorktrees,
        BaseCheckouts,
        RepositoryFiles,
        CommittedFiles,
        InitiativeBranches,
        BranchPublicationChecks,
        BranchDeletions,
        GitStates,
        GitStateOperations,
        ProjectWebEvents,
        PullRequestWebEvents,
        CiRunWebEvents,
        ProjectResponder,
        ProjectOfficeTools,
        ProjectGitStateOfficeActions,
        ProjectOfficeActions,
        ProjectRecords,
        ProjectDeviceLines,
        InstalledAndroidVersions,
        PullRequestRecords,
      ],
      exports: [
        ActionWorkflows,
        CommitPages,
        ActionRunSettings,
        ActionRunCheckouts,
        SharedCacheFillSources,
        ExperimentWorktrees,
        FinalCheckCheckouts,
        ActionLastRuns,
        BaseCheckouts,
        CommittedFiles,
        EngineLevelsChecks,
        InitiativeBranches,
        BranchPublicationChecks,
        BranchDeletions,
        GitStates,
        GitStateOperations,
        RunEnvironmentSetUpRegistry,
        ProjectSpaceRegistry,
        SessionPeople,
        RunEnvironmentSwitchRegistry,
        DevcontainerServices,
        TestTargets,
        ProjectActions,
        TestTargetsChatThreads,
        TestTargetsSetUpTasks,
        TestInstanceCheckouts,
        PairingDefinitionExports,
        ProjectRecords,
        ProjectDeviceLines,
        InstalledAndroidVersions,
        ProjectRoutineLines,
        ProjectService,
        ProjectFeatures,
        ProjectsFromRepositories,
        PullRequestRecords,
        TaskRunEnvironments,
        TaskWorktrees,
        TaskBases,
        IssueTasks,
        CiFailureTasks,
        CiFailures,
        IssueWriteBack,
        EnvironmentChecks,
        WorkstationCommands,
        CiRunWatch,
        PullRequestWatch,
      ],
    };
  }
}
