# Projects: module map

## Owns

- Projects (`projects`): path, Repository URL, mark, Icon and Logo (`project-images/`), install command and commands, install inputs, publishing mode and Publish's before/after lines, default Pipelines (and per Kind), the Pipeline for publishing a branch with its unticked Stages, skills use.
- Also on a Project: Project limit, Run environment and Shared cache settings, engine levels and own Stand-in list, feature switches (`PROJECT_FEATURE_REGISTRY`), issue and CI failure settings, Delete branches once merged, Server values route.
- Test targets (`test_targets`), Actions' definitions (`actions`), setting-change records (`project_setting_changes`), environment checks (`environment_checks`), Workstation commands (`workstation_command_runs`), git-state operations (`git_state_operations`).
- Pull requests (`pull_requests`, `PullRequestWatch`, `PullRequestActions`), CI runs (in memory, `CiRunWatch`), manual Workflows, issue links and write-backs (`issue_links`, `issue_write_backs`, `IssueWatch`), Set up test targets chats (`test_targets_chats`).
- CI failures (`ci_failures`, `ci_workflow_standings`): `CiFailureWatch` decides (rules in `domain/ci-failure.ts`), `CiFailureOpenings` words the Task and its log, `CiFailures` reads them.
- The Office's own git (`ports/git.ts`, `CommandLineGit`, `GitProcess`), locked per repository: worktrees, base checkouts (`BaseCheckouts`), Initiative branches, clones (`RepositoryClones`), repository files, `Publishing`, `Resolving`, `BranchDeletions`, Publish a branch's checks (`BranchPublicationChecks`), detached checkouts, reads (`GitStates`).
- Where commands run (`TaskCommandRunner`: host or run environment), the Project-command condition, Agents' commands (`AgentCommands`).
- Office actions in `ProjectOfficeActions` (`rerun_ci_run`, `start_workflow`, `PROJECT_SETTINGS_OFFICE_ACTIONS`, `SET_UP_RUN_ENVIRONMENT_ACTION`).

## Talks to

- Code hosts through the `CodeHost` port and `CodeHosts` (today `GitHubCodeHost` over the github module's `GitHubPullRequests`/`GitHubIssues`); Office identity's `RemoteNeeds`.
- Serves Work (`ProjectService`, `TaskWorktrees`, `GitStates`, `GitStateOperations`, by `useExisting` `InitiativeBranches` as `ProjectInitiativeBranches` and `BranchPublicationChecks` as `ProjectBranchPublications`, `ProjectsFromRepositories` as `NewProjects`, `BranchDeletions`, `PullRequestRecords`, `CiFailures` as `TaskCiFailures`).
- Serves Pipelines (`TaskWorktrees` as `TaskGit`/`TaskCommands`/`TaskPublishing`, `ProjectService` as `ProjectDefaults`), Conversations (`BaseCheckouts`, `ProjectRecords`, `ProjectService.outputMaskOf`, `EnvironmentChecks`).
- For Devices (`startRunEnvironment`, `PairingDefinitionExports`), Test instances (`TestInstanceCheckouts`), `ExperimentWorktrees`, Run environments (`SharedCacheFillSources`), Actions (`ActionRunSettings`, `ActionRunCheckouts`, `ActionWorkflows`), Activity, Notifications (watches, `needingAttention`).
- Registries others fill (Projects can't import them): `TaskBases`, `IssueTasks`, `CiFailureTasks`, `TestTargetsSetUpTasks` (Work); `TestTargetsChatThreads`, `SessionPeople`, `RunEnvironmentSwitchRegistry` (Conversations/Run environments).
- More registries: `TaskRunEnvironments`, `RunEnvironmentSetUpRegistry`, `DevcontainerServices`, `TaskRunEnvironmentRunner` (Run environments); `ProjectDeviceLines`, `InstalledAndroidVersions` (Devices); `ActionLastRuns` (Actions); `EngineLevelsChecks` (People); `ProjectSpaceRegistry` (Files).
- `UserNames`→`Users.namesOf`. Platform `external-calls`: `GitProcess` records commands with `reaches`.
- Engine (`EngineModels`, `EngineReferenceLock`, `EngineReferenceMoves` via `ProjectLevelMoves`), `KnownPipelines`→`PipelineLibrary`, Skills, MCP servers, Busy work. Bindings in [app.module.ts](../../app.module.ts).

## Traps

- Registered once in `AppModule`: one lock per repository.
- Never run git by remote name: resolve the URL (`ls-remote --get-url`, `remote get-url --push`); identity is the URL git reaches (`reachedUrlOf`).
- Initiative branches are made by `Git.createRef`, moved by `Git.moveRef`, never `setRef`; `removeRef` checks the expected commit; `InitiativeBranches` never pushes.
- `TaskBases.of` throws while no lookup is registered, never falling back to the base branch; fixtures register `TaskBasesForTests`. A Task's branch is `branchOfTask`'s (async), never `office/<task>`.
- A branch made anew or reset starts at `Worktrees.startPointOn` (a try's change).
- Publish lands one commit (`Git.writeCommit` on the fetched base, `pushCommit`); merge mode takes a moved base in by a merge, never a rebase. "Nothing to publish" asks `Git.addsNothing`, not `contains`. HEAD is left at the `merged` Publication's `head`. A clean first merge before a conflict has moved HEAD (`conflicted.commit`, `ResolveStart.commit`).
- A Publish a branch Task's Publish is `BranchPublishing`; the steps it shares with `Publishing` are `PublishSteps`.
- A Task's `TaskBase` is the base branch, `existing-branch` (origin `initiative` or `chosen`, the Target branch), `publishing-task`, `pull-request` or `publish-branch`: worktrees, Publish, Resolve and branch deletion read it; the Target branch is never deleted; who holds it is `TargetBranchCheckouts`'s (a clean clone in `repositories/` is detached).
- Publishing Task, Conflict resolution and Publish a branch worktrees hold an existing branch (`addOnExistingBranch`). A fix Task's Publish into a branch the Publishing Task's worktree holds fast-forwards that worktree; Pipelines keeps it from running during that Task's Stage.
- A held Task's worktree is detached while a Publish a branch Task holds its `office/<id>`; only `releaseSourceBranch`/`reattachHeldWorktree` reattach it, called by Pipelines (Projects can't hear `TaskStateChanged`).
- A pull request row ends only through `PullRequestRepository.end` (never `save`), and only its ender publishes.
- Watches list every Project: tests build them over their own on a fake GitHub (`pull-request-watch.fixtures.ts`, `ci-run-watch.fixtures.ts`); non-uuid Task ids use `PullRequestRepositoryForTests`.
- A CI failure is claimed with its Task's id before the Task is made, so a round cut short is finished, never doubled; passes are kept again once its runs change (`passesKeptOf`); the code host's words are masked before kept.
- Secret values never leave the service (`shownEnvironment`, `shownTestTargets`); a Proposal carries them by name, values kept from the row. Output goes through one `OutputMask`.
- Every everyday setting change is recorded in `project_setting_changes` only by the repository saving it, in the same transaction; callers pass who, not a summary, which never names a value.
- `BaseCheckouts.refresh` calls during a sweep share the next; a base at the fresh commit isn't checked out; one with no folder is skipped.
- `Worktrees.open` and `installOnce` lock per path under two `KeyedLocks` (this process).
- A set command is never cleared (only at add may one be blank); a key never changes (Pipelines name it); `install` and `publish` are reserved. Nothing runs a blank line (`could-not-run`, `no-command`, `skipped`).
- The Pipeline for publishing a branch: a null `pipelineId` is the built-in `PUBLISH_A_BRANCH_PIPELINE`, looked up by id only; none in the library reads as unset.
- Test handling goes by command kind.
- `CommandRun.output` is filtered, `wholeOutput` the last 64 KB; a 16 MB tail feeds both.
- An install record holds where it ran (host or image key); a failed run environment is `could-not-run`.
- An Agent's command runs as given (Pipelines judged it); on the host in the Agents' Bash (`inAgentBash`), never the Project's shell.
- Limits held twice, kept equal by tests: `PROJECT_LIMIT_MAX`, `IMAGE_SIZE_LIMIT`/`IMAGE_UPLOAD_BYTES`, `TEST_TARGET_MEMORY_MEGABYTES`; contracts' `PROJECT_FEATURES` equals the registry.
- An image's bytes never change; keep the content route's headers (they stop an SVG's script).
- Starting git is slow: never per Project on a list. `ProjectIssueHosts` keeps each remote URL until `Git.trackingMarkOf` changes (a removed folder's too). A watch's round asks one `forRound()`, not `of`.
- `GitProcess.output` decodes UTF-8: read pictures with `bytes`; ask `sizeOf` first (64 MB cap). `ls-tree` by a literal pathspec.
- Clones are made hidden, then moved.
- `ExternalCallProjects.nameOf` reads memory only.
- A switched-off feature refuses with `FeatureSwitchedOff` (a `ProjectRefused`).
- Test instances (`OFFICE_TEST_INSTANCE`) refuse with `TestInstanceRefused`, and never schedule `CiFailureWatch`.
- Engine level saves hold `EngineReferenceLock`, publishing after release; the own Stand-in list changes one at a time (`useOwnStandIns`, `placeStandIn`, `removeStandIn`), never saved whole. Old engine columns stay unread for a rollback; Proposals and `set_by` keep shapes the release before reads.
- `GitStateOperations` rejudges under `exclusively`; Work starts a Task's row; `started` rows end `interrupted` at start.
- A release before `reopen` write-backs sends a non-comment action as a close.
- `PostgresProjectRepository.find`/`list` go through platform `readOnce`; writes through `forgettingReads`.

## Spec

- [2.1.1 Projects](../../../../../docs/spec/2.1.1-projects.md), [5.5 Git and isolation](../../../../../docs/spec/5.5-git-and-isolation.md), [2.3.4 Publish](../../../../../docs/spec/2.3.4-publish.md), [2.12 Test instances](../../../../../docs/spec/2.12-test-instances.md)
- [2.15 Actions](../../../../../docs/spec/2.15-actions.md), [2.13 Connected devices](../../../../../docs/spec/2.13-connected-devices.md), [5.4.5 Engines and cascade](../../../../../docs/spec/5.4.5-engines-and-cascade.md), [6 Permissions](../../../../../docs/spec/6-permissions-and-safety.md)
- [screens/project-page.md](../../../../../docs/spec/screens/project-page.md), [screens/pull-requests.md](../../../../../docs/spec/screens/pull-requests.md), [screens/ci-runs.md](../../../../../docs/spec/screens/ci-runs.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

BaseCheckouts, BaseCheckout, BranchDeletions, BranchPublicationChecks, BranchPublicationChoices, BranchPublicationRequest, CommitPages, CommittedFiles, InitiativeBranches, InitiativeBranchMaking, ProjectFeatures, ProjectRecords, ProjectDeviceLines, ProjectDeviceLine, ProjectDeviceLister, InstalledAndroidVersions, InstalledAndroidVersionLister, ProjectRoutineLines, ProjectRoutineLine, ProjectRoutineLister, ProjectService, recordSettingChange, ProjectSettingChanges, ProjectSetting, ProjectSettingChange, SettingChangedBy, SettingChangeUser, PullRequestRecords, PullRequest, EngineLevelsChecks, EngineLevelsCheck, EngineLevelsSave, RunEnvironmentSetUpRegistry, RunEnvironmentSetUp, SessionPeople, ProjectSpaceRegistry, ProjectSpaceSource, ProjectSpaceOfProject, ProjectSpaceState, PersonCard, SessionPeopleSource, ActedBy, ActingPerson, ActingUser, RunEnvironmentSwitchRegistry, RunEnvironmentSwitch, DevcontainerServices, DevcontainerServicesReader, TestTargets, InstallTargetLaunchSettings, RunTargetLaunchSettings, TestTargetCommandBefore, TestTargetLaunchSettings, TestTargetsChatThreads, TestTargetsChatThreadSource, TestTargetsChatThreadStart, NOBODY_ONBOARDS_PROJECTS, TestTargetsChatProposal, TestTargetsChatThread, TestTargetsSetUpTasks, TestTargetsSetUpTask, TestTargetsSetUpTaskLookup, TestInstanceCheckouts, WorkstationBuild, WorkstationBuildEnd, PairingDefinitionExports, ExportedDefinition, DEFAULT_PORT_VARIABLE, EditedTestTarget, InstallTestTarget, RunTestTarget, TestTarget, TestTargetField, TestTargetSetter, EntryPoint, ProjectActions, ActionLastRuns, ActionLastRun, ActionLastRunReader, ActionRunCheckouts, ActionRunCommandEnd, ActionRunCommandLine, ActionRunTip, ActionRunVariable, WorkstationActionRun, ExperimentWorktrees, ExperimentCommand, ExperimentCommandEnd, ExperimentInProject, ExperimentVersion, FitOnBase, FinalCheckCheckouts, FinalCheckCommand, FinalCheckRun, SharedCacheFillSources, SharedCacheFillSource, ActionRunSettings, ActionRunProject, ProjectCommandRunSettings, ActionWorkflows, ActionCiRun, ActionWorkflowStart, CiRunStatus, CommandOutcome, ProjectEnvironment, ProjectVariable, Action, ActionField, ActionFields, ActionKind, ActionSetter, ProjectCommandActionSettings, TestTargetActionSettings, WorkflowActionSettings, ACTION_TIME_LIMIT_MINUTES, ACTION_RESERVED_VARIABLES, ActionsToPropose, ProposedAction, ProposedActions, ProposedTestTarget, ProposedTestTargetFields, ProposedTestTargets, TestTargetsToPropose, ProjectsFromRepositories, STAGE_RUNS_FILE_VARIABLE, TaskRunEnvironments, CommandWait, TaskRunEnvironmentCommand, TaskInRunEnvironment, TaskRunEnvironmentRunner, RunEnvironmentInstall, FinishedCommand, OutputMask, SecretValue, TaskWorktrees, SessionWorktree, BranchCheckout, TaskBases, TaskBaseLookup, IssueTasks, IssueTaskCreator, NewIssueTask, CiFailureTasks, CiFailureTaskMaker, CiFailureTaskStanding, NewCiFailureTask, CiFailures, CiFailuresOfTask, CiFailureLimitReached, CiFailureNotTheCodes, CiFailuresChanged, CiFailure, NotTheCodes, CI_FAILURE_TASKS_IN_A_ROW, IssueWriteBack, IssueDropReason, IssueUser, TaskBase, GitStates, AHEAD_SUBJECTS_LIMIT, UNCOMMITTED_PATHS_LIMIT, AheadBehind, BranchGitStateRead, BranchState, CheckoutKind, CheckoutPlace, KeptRef, OwnCheckoutState, ProjectGitStateRead, RepositoryRead, RepositoryWorktree, TargetStanding, TaskGitStateRead, UncommittedPaths, WorktreeHead, WorktreeLine, WorktreeState, GitStateOperations, DetachOfficeCloneInput, DiscardChangesInput, FastForwardBranchInput, GitStateOperationAnswer, GitStateOperationRequest, ReleaseWorktreeInput, TaskGitStateOperationRecordStart, DISCARD_PATHS_LIMIT, FORMER_USER, GIT_STATE_OPERATION_KINDS, GIT_STATE_OPERATION_OUTCOME_WORDS, gitStateAuthorOf, GitStateMadeBy, GitStateOperationAuthor, GitStateOperationEnd, GitStateOperationKind, GitStateOperationOutcome, GitStateOperationRecord, GitStateSnapshot, NamedGitStateOperationRecord, TaskGitStateOperationKind, GitStateOperationRecorded, allowedByConsultant, discardApprovalLines, gitStateOperationWords, releaseApprovalLines, PublishingBranchPush, WorkstationCommandFinished, WorkstationCommandRunRecord, WorkstationCommands, WorkstationCommandRequest, EnvironmentCheckFinished, EnvironmentCheckProgressed, EnvironmentCheckStarted, ProjectAdded, ProjectAfterPublishingCommandChanged, ProjectBeforePublishingCommandChanged, ProjectCommandAdded, ProjectCommandChanged, ProjectCommandRemoved, ProjectDefaultPipelineChanged, ProjectEngineChanged, ProjectEnvironmentChanged, ProjectImageChanged, ProjectInstallCommandChanged, ProjectInstallInputsChanged, ProjectSharedCacheChanged, ProjectLimitChanged, ProjectMarkChanged, ProjectRenamed, ProjectPipelineForPublishingABranchChanged, ProjectPublishingModeChanged, ProjectDeleteMergedBranchesChanged, ProjectRunEnvironmentChanged, ProjectAndroidVersionChanged, ProjectSkillUseChanged, ProjectTestTargetsChanged, ProjectActionsChanged, ProjectUseProjectSkillsChanged, ProjectFeaturesChanged, PUBLISH_A_BRANCH_PIPELINE, androidVersionWords, NewProject, ProjectCommand, ProjectCommandFields, ProjectCommandKind, ModelEffort, ProjectEngine, ProjectEngineDefault, ProjectEnginePerson, ProjectStandIns, RunEnvironmentAnswer, RunEnvironmentSetting, EnvironmentChecks, AwaitedEnvironmentCheckOptions, EnvironmentCheckOptions, CiRunWatch, CiRun, CiRunList, PullRequestWatch, PullRequestList, EnvironmentCheck, CiRunsChecked, PullRequestClosed, PullRequestsChecked, PullRequestMerged, PullRequestOpened, PullRequestReopened, PullRequestEndedBy, MergeMethod, ProjectNotFound, ProjectRefused, FeatureSwitchedOff, PROJECT_FEATURES, isFeatureOn, switchedOffWords, ProjectFeature, ProjectFeatureStates, ProjectFeatureSwitches, TestInstanceRefused, RefusedInTestInstance, commandEditsProblems, CommandEdit, commandEditsOfProposed, proposedCommands, CommandsToPropose, ProposedCommand, ProposedCommands, ProjectsModule

## Domain events

- `domain/ci-failure-events.ts`: CiFailuresChanged, CiFailureLimitReached, CiFailureNotTheCodes
- `domain/ci-run-events.ts`: CiRunsChecked
- `domain/environment-check-events.ts`: EnvironmentCheckStarted, EnvironmentCheckProgressed, EnvironmentCheckFinished
- `domain/git-state-operation-events.ts`: GitStateOperationRecorded
- `domain/issue-link-events.ts`: IssuesImported, IssueLinkChanged
- `domain/project-events.ts`: ProjectAdded, ProjectInstallCommandChanged, ProjectBeforePublishingCommandChanged, ProjectAfterPublishingCommandChanged, ProjectCommandAdded, ProjectCommandChanged, ProjectCommandRemoved, ProjectInstallInputsChanged, ProjectEnvironmentChanged, ProjectDeleteMergedBranchesChanged, ProjectAskWhenNotReportedMetChanged, ProjectPublishingModeChanged, ProjectRunEnvironmentChanged, ProjectAndroidVersionChanged, ProjectLimitChanged, ProjectRenamed, ProjectMarkChanged, ProjectImageChanged, ProjectDefaultPipelineChanged, ProjectPipelineForPublishingABranchChanged, ProjectKindDefaultPipelineChanged, ProjectIssueSettingsChanged, ProjectCiFailureSettingsChanged, ProjectSharedCacheChanged, ProjectFeaturesChanged, ProjectEngineChanged, ProjectUseProjectSkillsChanged, ProjectSkillUseChanged, ProjectTestTargetsChanged, ProjectActionsChanged
- `domain/pull-request-events.ts`: PullRequestOpened, PullRequestMerged, PullRequestClosed, PullRequestReopened, PullRequestsChecked, PullRequestBranchPushed
- `domain/repository-clone-events.ts`: RepositoryCloneStarted, RepositoryCloneProgressed, RepositoryCloneFinished
- `domain/test-targets-chat-events.ts`: TestTargetsChatAsked
- `domain/workstation-command-events.ts`: WorkstationCommandFinished

## HTTP routes (under `/api`)

- `GET /ci-failures`: CiFailuresController.ofTask
- `GET /ci-runs`: CiRunsController.list
- `POST /ci-runs/refresh`: CiRunsController.refresh
- `GET /projects/:projectId/workflows`: CiRunsController.workflows
- `GET /projects/:projectId/refs`: CiRunsController.refs
- `GET /projects/:id/environment-check`: EnvironmentChecksController.latest
- `POST /projects/:id/environment-check`: EnvironmentChecksController.start
- `GET /projects/:id/git-state-operations`: GitStateOperationsController.newest
- `GET /projects/:id/issues`: IssuesController.openIssues
- `GET /issue-links`: IssuesController.linkOf
- `GET /projects/:id/actions`: ProjectActionsController.list
- `PUT /projects/:id/actions`: ProjectActionsController.change
- `POST /projects/:id/images/:image/:palette`: ProjectImagesController.change
- `GET /projects/:id/images/:imageId/content`: ProjectImagesController.content
- `GET /projects/:id/server-values`: ProjectServerValuesController.list
- `GET /projects/:id/setting-changes`: ProjectSettingChangesController.latest
- `GET /projects/:id/test-targets`: ProjectTestTargetsController.list
- `PUT /projects/:id/test-targets`: ProjectTestTargetsController.change
- `POST /projects`: ProjectsController.add
- `GET /projects`: ProjectsController.list
- `GET /projects/:id`: ProjectsController.read
- `PUT /projects/:id/install-command`: ProjectsController.changeInstallCommand
- `POST /projects/:id/commands`: ProjectsController.addCommand
- `PUT /projects/:id/commands/:key`: ProjectsController.changeCommand
- `DELETE /projects/:id/commands/:key`: ProjectsController.removeCommand
- `PUT /projects/:id/install-inputs`: ProjectsController.changeInstallInputs
- `PUT /projects/:id/environment`: ProjectsController.changeEnvironment
- `PUT /projects/:id/android-version`: ProjectsController.changeAndroidVersion
- `PUT /projects/:id/pipeline-for-publishing-a-branch`: ProjectsController.changePipelineForPublishingABranch
- `GET /projects/:id/remote-needs`: ProjectsController.remoteNeeds
- `GET /projects/:id/skills`: ProjectsController.skills
- `GET /pull-requests`: PullRequestsController.list
- `POST /pull-requests/refresh`: PullRequestsController.refresh
- `GET /pull-requests/:id/merge-methods`: PullRequestsController.mergeMethods
- `POST /pull-requests/:id/merge`: PullRequestsController.merge
- `POST /repositories/clones`: RepositoryClonesController.start
- `GET /repositories/clones/:id`: RepositoryClonesController.read
- `GET /projects/:id/branches`: RepositoryFilesController.branches
- `GET /projects/:id/commits/:commit/folder`: RepositoryFilesController.folder
- `GET /projects/:id/commits/:commit/file`: RepositoryFilesController.file
- `GET /projects/:id/commits/:commit/file-preview`: RepositoryFilesController.preview
- `GET /projects/:id/tasks/:taskId/changes`: TaskChangesController.read
- `GET /projects/:id/test-targets/chat`: TestTargetsChatsController.read
- `POST /projects/:id/test-targets/chat`: TestTargetsChatsController.ask
- `GET /projects/:id/workstation-commands`: WorkstationCommandsController.newest

## Tables

- `adapters/postgres/actions.schema.ts`: actions
- `adapters/postgres/ci-failures.schema.ts`: ci_failures, ci_workflow_standings
- `adapters/postgres/environment-checks.schema.ts`: environment_checks
- `adapters/postgres/git-state-operations.schema.ts`: git_state_operations
- `adapters/postgres/issue-links.schema.ts`: issue_links, issue_write_backs
- `adapters/postgres/project-setting-changes.schema.ts`: project_setting_changes
- `adapters/postgres/projects.schema.ts`: projects
- `adapters/postgres/pull-requests.schema.ts`: pull_requests
- `adapters/postgres/test-targets-chats.schema.ts`: test_targets_chats
- `adapters/postgres/test-targets.schema.ts`: test_targets
- `adapters/postgres/workstation-command-runs.schema.ts`: workstation_command_runs

## Files

### ./

- `ci-run-watch.fixtures.ts`: CiRunTestbed, REPOSITORY
- `index.domain.ts`: FORMER_USER
- `index.fixtures.ts`: createTemporaryRepository, gitIn, REAL_GIT_TEST, TemporaryRepository, UserNamesForTests, UserNamesForTestsModule
- `projects.controller.fixtures.ts`: startProjectsApplication, projectsHttp
- `projects.module.ts`: ProjectsModuleOptions, ProjectsModule
- `pull-request-watch.fixtures.ts`: REPOSITORY, OwnProjects, SignedInGitHub, PullRequestWatchTestbed
- `worktrees.fixtures.ts`: COUNTING_INSTALL, worktreesOnATemporaryRepository

### adapters/git/

- `command-line-git.fixtures.ts`: serviceVariables, WorktreeMaker, exists, movedMainMaker
- `command-line-git.ts`: CommandLineGit
- `git-branch-tip.ts`: readBranchTip
- `git-clone.ts`: remoteBranchesOf, reachedUrlOf, cloneRepository, progressOf
- `git-commit-tree.ts`: commitTreeOf
- `git-process.ts`: ReachedRemote, GitCall, GitResult, GitProcess
- `publishing-testbed.fixtures.ts`: PUBLISHING_TEST, commitMessage, CodeHostForTests, PublishingTestbed
- `repository-locks.ts`: RepositoryLocks
- `temporary-repository.fixtures.ts`: REAL_GIT_TEST, TemporaryRepository, createTemporaryRepository, gitIn, commitOnOrigin
- Tests: command-line-git-branches.full.test.ts, command-line-git-branches.test.ts, command-line-git-identity.test.ts, command-line-git-locks.test.ts, command-line-git-merges.full.test.ts, command-line-git-merges.test.ts, command-line-git-worktrees.full.test.ts, command-line-git-worktrees.test.ts, git-process.test.ts, repository-locks.test.ts

### adapters/github/

- `github-code-host.ts`: GitHubCodeHost
- Tests: github-code-host.test.ts

### adapters/http/

- `acted-by-responses.ts`: toAuthorResponse
- `ci-failure-responses.ts`: toCiRunFailureResponse, toTaskCiFailureResponse
- `ci-failures.controller.ts`: CiFailuresController
- `ci-runs.controller.ts`: CiRunsController
- `environment-checks.controller.fixtures.ts`: PASSES, FAILS, NEEDS_GREETING, SLEEPS, GREETING, states, CHECK_TIMEOUT, environmentChecksHttp
- `environment-checks.controller.ts`: EnvironmentChecksController
- `git-state-operation-response.ts`: toNamedGitStateOperationResponse, toGitStateOperationResponse
- `git-state-operations.controller.ts`: GitStateOperationsController
- `issue-responses.ts`: toOpenIssueResponse, toIssueLinkResponse
- `issues.controller.ts`: IssuesController
- `project-actions.controller.fixtures.ts`: aProjectCommandAction, aWorkflowAction
- `project-actions.controller.ts`: ProjectActionsController
- `project-images.controller.fixtures.ts`: PNG, BINARY_PNG, SVG_WITH_A_SCRIPT, commitImages, anImagesRepository, projectImagesHttp
- `project-images.controller.ts`: ProjectImagesController
- `project-office-actions.controller.ts`: ProjectOfficeActionsController
- `project-refusals.filter.ts`: ProjectRefusalsFilter
- `project-responder.ts`: ProjectResponder
- `project-responses.ts`: toProjectResponse, toEnvironmentResponse
- `project-server-values-responses.ts`: toProjectMcpServerValuesResponse
- `project-server-values.controller.ts`: ProjectServerValuesController
- `project-setting-changes.controller.ts`: ProjectSettingChangesController
- `project-test-targets.controller.fixtures.ts`: commitEntryPoints, commitGradleWrapper, aHostedTarget, anInstallOnADeviceTarget, aBuildToInstallTarget
- `project-test-targets.controller.ts`: ProjectTestTargetsController
- `projects.controller.ts`: ProjectsController
- `pull-request-refusals.filter.ts`: PullRequestRefusalsFilter
- `pull-requests.controller.ts`: PullRequestsController
- `repository-clones.controller.fixtures.ts`: HOST, UNANSWERED, aClonesRepository, repositoryClonesHttp
- `repository-clones.controller.ts`: RepositoryClonesController
- `repository-files.controller.ts`: RepositoryFilesController
- `setting-changed-by.ts`: byUser
- `task-changes.controller.ts`: TaskChangesController
- `test-targets-chats.controller.ts`: TestTargetsChatsController
- `workstation-commands.controller.ts`: WorkstationCommandsController
- Tests: ci-runs.controller.test.ts, environment-checks.controller.full.test.ts, environment-checks.controller.test.ts, git-state-operations.controller.test.ts, issues.controller.test.ts, project-actions.controller.test.ts, project-features.controller.test.ts, project-images.controller.full.test.ts, project-images.controller.test.ts, project-setting-changes.controller.test.ts, project-test-targets.controller.full.test.ts, project-test-targets.controller.test.ts, projects.controller.full.test.ts, projects.controller.test.ts, pull-requests.controller.test.ts, repository-clones.controller.full.test.ts, repository-clones.controller.test.ts, repository-files.controller.full.test.ts, repository-files.controller.test.ts, test-targets-chats.controller.test.ts, workstation-commands.controller.test.ts

### adapters/office-actions/

- `project-action-handler.ts`: CallFrom, Caller, ProjectActionHandler, AnyProjectActionHandler, handler
- `project-git-state-office-actions.ts`: ProjectGitStateOfficeActions
- `project-office-actions.ts`: ProjectOfficeActions
- Tests: project-git-state-office-actions.test.ts, project-office-actions.test.ts, project-settings-office-actions.test.ts

### adapters/office-tools/

- `project-office-tools.ts`: LIST_PROJECTS, READ_REPOSITORY, ProjectOfficeTools
- Tests: project-office-tools.full.test.ts

### adapters/postgres/

- `actions.schema.ts`: actions
- `ci-failures.schema.ts`: ciFailures, ciWorkflowStandings
- `environment-checks.schema.ts`: environmentChecks
- `git-state-operations.schema.ts`: gitStateOperations
- `issue-links.schema.ts`: issueLinks, issueWriteBacks
- `postgres-action-repository.ts`: PostgresActionRepository
- `postgres-ci-failure-repository.ts`: PostgresCiFailureRepository
- `postgres-environment-check-repository.ts`: PostgresEnvironmentCheckRepository
- `postgres-git-state-operation-repository.ts`: PostgresGitStateOperationRepository
- `postgres-issue-link-repository.ts`: PostgresIssueLinkRepository
- `postgres-project-repository.ts`: PostgresProjectRepository
- `postgres-project-setting-change-repository.ts`: PostgresProjectSettingChangeRepository, recordSettingChange
- `postgres-pull-request-repository.ts`: PostgresPullRequestRepository
- `postgres-test-target-repository.ts`: PostgresTestTargetRepository
- `postgres-test-targets-chat-repository.ts`: PostgresTestTargetsChatRepository
- `postgres-workstation-command-run-repository.ts`: PostgresWorkstationCommandRunRepository
- `project-setting-changes.schema.ts`: projectSettingChanges
- `projects.schema.ts`: EarlierProjectRoleOverride, StoredProjectCommand, projects
- `pull-requests.schema.ts`: pullRequests
- `stored-action.ts`: StoredActionSettings, StoredAction, storedAction, actionOfStored
- `stored-environment.ts`: StoredEnvironment, environmentOfStored
- `stored-test-target.ts`: StoredTestTargetSettings, StoredTestTarget, storedTestTarget, testTargetOfStored
- `test-targets-chats.schema.ts`: testTargetsChats
- `test-targets.schema.ts`: testTargets
- `workstation-command-runs.schema.ts`: workstationCommandRuns
- Tests: actions-migration.test.ts, postgres-action-repository.test.ts, postgres-ci-failure-repository.test.ts, postgres-git-state-operation-repository.test.ts, postgres-issue-link-repository.test.ts, postgres-project-repository.full.test.ts, postgres-project-repository.test.ts, postgres-pull-request-repository.test.ts, postgres-test-target-repository.test.ts, postgres-workstation-command-run-repository.test.ts, project-commands-migration.test.ts, project-engine-migration.test.ts, project-features-migration.test.ts, project-image-versions-migration.test.ts, pull-request-merge-method-migration.test.ts, run-environment-migration.test.ts

### adapters/shell/

- `shell-command-runner.fixtures.ts`: aCommandsFolder
- `shell-command-runner.ts`: ShellCommandRunner
- Tests: shell-command-runner.full.test.ts, shell-command-runner.test.ts

### adapters/websocket/

- `ci-run-web-events.ts`: CiRunWebEvents
- `issue-web-events.ts`: IssueWebEvents
- `project-web-events.ts`: ProjectWebEvents
- `pull-request-web-events.ts`: PullRequestWebEvents

### application/

- `action-last-runs.ts`: ActionLastRun, ActionLastRunReader, ActionLastRuns
- `action-run-checkouts.ts`: ActionRunTip, ActionRunCommandLine, ActionRunVariable, WorkstationActionRun, ActionRunCommandEnd, ActionRunCheckouts
- `action-run-settings.ts`: ActionRunProject, ProjectCommandRunSettings, ActionRunSettings
- `action-workflows.ts`: ActionWorkflowStart, ActionCiRun, ActionWorkflows
- `agent-commands.ts`: AgentCommand, AgentCommandOptions, AgentCommandEnd, AgentCommands
- `base-checkouts.ts`: BaseCheckout, InitiativeBranchReads, BaseCheckouts
- `branch-deletions.ts`: BranchDeletions
- `branch-publication-checks.ts`: BranchPublicationAction, BranchPublicationRequest, PublishableBranchKind, BranchPublicationChoices, BranchPublicationChecks, suggestedMessage
- `branch-publishing.ts`: BranchPublishing
- `branch-updates.ts`: UncommittedChangesInWorktree, BranchUpdates
- `ci-failure-fixes.ts`: CiFailureFixes
- `ci-failure-openings.ts`: MOST_JOB_LOGS_READ, CiFailureOpenings
- `ci-failure-tasks.ts`: NewCiFailureTask, CiFailureTaskStanding, CiFailureTaskMaker, CiFailureTasks
- `ci-failure-watch.fixtures.ts`: SWITCHED_ON_AT, minute, commitOf, aRun, CiRunsForTests, CiHostForTests, CiHostOfEveryProject, HistoryForTests, CiFailureTaskMakerForTests
- `ci-failure-watch.ts`: CI_FAILURE_WATCH, CI_FAILURE_WATCH_EVERY, CiFailureWatch
- `ci-failures.ts`: CiFailuresOfTask, CiFailures
- `ci-run-watch.ts`: CI_RUN_WATCH, CI_RUN_WATCH_EVERY, IDLE_CI_RUNS_EVERY, CI_REFRESH_AT_MOST_EVERY, EXPECTED_RUN_WITHIN, CI_RUNS_LISTED, CiRunProblem, CiRun, CiRunListing, CiRunList, ProjectOnHost, CiRunWatch
- `code-hosts.ts`: CodeHosts
- `command-environment.ts`: commandEnvironment
- `commit-pages.ts`: CommitPages
- `committed-files.ts`: CommittedFiles
- `detached-checkouts.ts`: DetachedCheckouts, branchRefusal
- `devcontainer-services.ts`: DevcontainerServicesReader, DevcontainerServices
- `engine-levels-checks.ts`: EngineLevelsSave, EngineLevelsCheck, EngineLevelsChecks
- `environment-checks.ts`: EnvironmentCheckOptions, AwaitedEnvironmentCheckOptions, EnvironmentChecks
- `experiment-worktrees.ts`: ExperimentInProject, ExperimentSessionPlace, ExperimentCommand, ExperimentCommandEnd, ExperimentVersion, FitOnBase, ExperimentWorktrees
- `external-call-projects.ts`: ExternalCallProjects
- `fetched-commits.ts`: FetchedCommits
- `final-check-checkouts.ts`: FinalCheckRun, FinalCheckCommand, FinalCheckCheckouts
- `first-commits.ts`: FIRST_COMMIT_MESSAGE, FirstCommits
- `folder-paths.ts`: isInside, realPathOf
- `git-state-operations.ts`: GitStateOperationRequest, ReleaseWorktreeInput, DiscardChangesInput, DetachOfficeCloneInput, FastForwardBranchInput, TaskGitStateOperationRecordStart, GitStateOperationAnswer, GitStateOperations
- `git-states.ts`: GitStateReadOptions, GitStates
- `initiative-branches.ts`: InitiativeBranchMaking, InitiativeBranchRemoval, InitiativeBranches
- `installed-android-versions.ts`: InstalledAndroidVersionLister, InstalledAndroidVersions
- `installed-files.ts`: InstalledFiles, installedFiles, stillStands, removeNewSince
- `issue-fixes.ts`: IssueFixes
- `issue-import.ts`: OPEN_ISSUES_LISTED, MOST_IMPORTED_AT_ONCE, OpenIssue, IssueImportResult, IssueLinkRecord, IssueImport
- `issue-tasks.ts`: NewIssueTask, IssueTaskCreator, InitiativeTasksLookup, IssueTasks
- `issue-watch.ts`: ISSUE_WATCH, ISSUE_WATCH_EVERY, IssueWatch
- `issue-write-back.ts`: IssueWriteBack
- `issue-write-backs.ts`: WRITE_BACK_RETRIED_FOR, IssueWriteBacks
- `live-log.ts`: noteInLiveLog
- `local-repositories.ts`: LocalRepository, LocalRepositories
- `manual-workflows.ts`: ManualWorkflowList, RefList, ManualWorkflows
- `pairing-definition-exports.ts`: ExportedDefinition, PairingDefinitionExports
- `project-actions.ts`: ProjectActions
- `project-checks.ts`: ProjectChecks
- `project-command-runner.ts`: ProjectCommand, ProjectCommandRunner, commandRunOf
- `project-device-lines.ts`: ProjectDeviceLine, ProjectDeviceLister, ProjectDeviceLines
- `project-features.ts`: ProjectFeatures, ensureFeatureOn
- `project-images.ts`: RepositoryImageFile, OpenedProjectImage, ProjectImages
- `project-issue-hosts.ts`: ProjectIssueHost, ProjectIssueHostsOfRound, RemoteReadListener, ProjectIssueHosts
- `project-level-moves.ts`: ProjectLevelMoves
- `project-records.ts`: ProjectRecords
- `project-remotes.ts`: ProjectRemotes
- `project-routine-lines.ts`: ProjectRoutineLine, ProjectRoutineLister, ProjectRoutineLines
- `project-service.ts`: RunEnvironmentAnswered, ProjectService
- `project-setting-changes.ts`: ProjectSettingChanges
- `project-space-registry.ts`: ProjectSpaceRegistry
- `projects-from-repositories.ts`: ProjectsFromRepositories
- `publish-steps.ts`: BranchHolder, TakeInContext, PublishedBranch, OpenedPullRequestRecord, PublishFailed, publishFailure, failure, conflicting, targetBranchNotOnRemoteError, branchRef, PublishSteps
- `publishing.ts`: Publishing
- `pull-request-actions.ts`: MergeMethodsOffer, PullRequestActions
- `pull-request-records.ts`: PullRequestNeedingAttention, PullRequestRecords
- `pull-request-watch.ts`: PULL_REQUEST_WATCH, PULL_REQUEST_WATCH_EVERY, REFRESH_AT_MOST_EVERY, PullRequestProblem, PullRequestList, PullRequestWatch
- `repositories-by-url.ts`: RepositoryByUrl, RepositoriesByUrl
- `repository-clones.ts`: NO_DEFAULT_BRANCH, RepositoryClones
- `repository-files.ts`: FOLDER_ENTRIES_LIMIT, BaseBranchCommit, RepositoryFolder, FileSizeLimit, RepositoryBranches, FilePreview, FileDownload, RepositoryFiles
- `repository-folder.ts`: FolderEntry, ManifestFile, RepositoryFolder, MANIFEST_CHARACTERS, isManifest, manifestOf, byName
- `repository-url.ts`: RepositoryUrl, RepositoryUrlReading, readRepositoryUrl, cloneFolderOf, clonePathOf
- `resolving.ts`: Resolving
- `run-environment-set-up-registry.ts`: RunEnvironmentSetUp, RunEnvironmentSetUpRegistry
- `run-environment-switch-registry.ts`: RunEnvironmentSwitch, RunEnvironmentSwitchRegistry
- `screenshots-folder.ts`: SCREENSHOTS_FOLDER, ensureScreenshotsFolder, keepingScreenshots
- `script-commands.ts`: MovedFiles, ScriptCommandRun, ScriptCommandOptions, ScriptCommands
- `session-people.ts`: SessionPeople
- `shared-cache-fill-sources.ts`: SharedCacheFillSource, SharedCacheFillSources
- `target-branch-checkouts.ts`: TargetBranchCheckout, RetryWords, TargetBranchCheckouts, targetCheckedOutRefusal
- `task-bases.fixtures.ts`: TaskBasesForTests
- `task-bases.ts`: TaskBaseLookup, TaskBases
- `task-command-runner.fixtures.ts`: taskCommandsOver
- `task-command-runner.ts`: CommandPlace, TaskCommand, TaskCommandRunner
- `task-run-environments.fixtures.ts`: ScriptedTaskRunEnvironments
- `task-run-environments.ts`: RunEnvironmentInstall, runEnvironmentInstallOf, TaskInRunEnvironment, STAGE_RUNS_FILE_VARIABLE, CommandWait, TaskRunEnvironmentCommand, TaskRunEnvironmentRunner, TaskRunEnvironments
- `task-worktrees.ts`: ScriptCommandResult, SessionWorktree, BranchChoices, TaskWorktrees
- `test-instance-checkouts.ts`: WorkstationBuild, WorkstationBuildEnd, TestInstanceCheckouts
- `test-targets-chat-threads.ts`: TestTargetsChatThreadStart, TestTargetsChatThreadSource, TestTargetsChatThreads
- `test-targets-chats.ts`: FollowedTestTargetsChat, ProjectTestTargetsChat, TestTargetsChats
- `test-targets-set-up-tasks.ts`: TestTargetsSetUpTask, TestTargetsSetUpTaskLookup, TestTargetsSetUpTasks
- `test-targets.ts`: TestTargetLaunchSettings, RunTargetLaunchSettings, InstallTargetLaunchSettings, TestTargetCommandBefore, TestTargets, runnableCommandsOf
- `workflow-starts.ts`: WorkflowStarted, WorkflowStarts
- `workstation-commands.ts`: RUNS_LISTED, WorkstationCommandRequest, WorkstationCommands
- `worktrees.ts`: BaseBranch, TaskWorktree, BranchCheckout, InstallOptions, TaskInstallOptions, Installation, TaskChanges, ThrowawayWorktree, Worktrees
- Tests: action-run-checkouts.test.ts, action-run-settings.test.ts, agent-commands.full.test.ts, base-checkouts.full.test.ts, branch-deletions.test.ts, branch-lists-during-a-fetch.test.ts, branch-publication.test.ts, branch-updates.full.test.ts, ci-failure-watch.test.ts, ci-failures.test.ts, ci-run-watch.full.test.ts, ci-run-watch.test.ts, command-environment.full.test.ts, committed-files.test.ts, environment-checks.test.ts, experiment-worktrees.test.ts, external-call-projects.test.ts, final-check-checkouts.test.ts, git-state-operations.test.ts, git-states.full.test.ts, initiative-branches.test.ts, initiative-task-branches.full.test.ts, issues.test.ts, local-repositories.full.test.ts, pairing-definition-exports.test.ts, project-actions.test.ts, project-checks.full.test.ts, project-images.full.test.ts, project-issue-hosts.full.test.ts, project-levels-engine-removal.full.test.ts, project-records.full.test.ts, project-service-commands.test.ts, publishing-auto-mode.test.ts, publishing-branch-only.full.test.ts, publishing-conflict-resolution.full.test.ts, publishing-conflict-resolution.test.ts, publishing-initiative-branch.test.ts, publishing-issue-fixes.test.ts, publishing-merge.full.test.ts, publishing-merge.test.ts, publishing-publish-branch.test.ts, publishing-publishing-task.test.ts, publishing-pull-request.full.test.ts, publishing-pull-request.test.ts, publishing-test-instance.test.ts, pull-request-actions.test.ts, pull-request-watch.full.test.ts, pull-request-watch.test.ts, repositories-by-url.full.test.ts, repository-files.full.test.ts, repository-url.full.test.ts, resolving.full.test.ts, script-commands.full.test.ts, shared-cache-fill-checkouts.test.ts, shared-cache-fill-sources.test.ts, target-branch.test.ts, task-command-runner.test.ts, test-instance-checkouts.test.ts, workstation-commands.test.ts, worktrees.full.test.ts, worktrees.test.ts

### domain/

- `acted-by.ts`: ActingUser, ActingPerson, ActedBy, byTheUser
- `action.ts`: ACTION_KINDS, ActionKind, ACTION_KIND_NAMES, ACTION_NAME_MAX_LENGTH, ACTION_TIME_LIMIT_MINUTES, ACTION_RESERVED_VARIABLES, ACTION_FIELDS, ActionField, ProjectCommandActionSettings, TestTargetActionSettings, WorkflowActionSettings, ActionFields, ActionSetter, ActionSetBy, Action, ActionContext, actionLabel, workflowFileName, trimmedAction, markedAction, editedActions, sameSettings, sameField, changedFields, setByAfter, sameActions, removedKeys, actionProblems, reservedVariableProblems, reservedEnvironmentProblems
- `branch-deletion.ts`: BranchOwner, BranchCopy, BranchWork, BranchDeletionPreview, BranchDeletionRequest, BranchDeletion, BRANCH_WORK_SUBJECTS, DELETABLE_BRANCH_PREFIXES, sameCopies
- `branch-update.ts`: ConflictHandling, BranchUpdate
- `ci-failure-events.ts`: CiFailuresChanged, NotifiedCiRun, CiFailureLimitReached, CiFailureNotTheCodes
- `ci-failure-record.ts`: CiFailureOutcome, CiWorkflowOnBranch, NotTheCodes, CiFailure, orderOf
- `ci-failure-settings.ts`: CiFailureSettings, DEFAULT_CI_FAILURE_SETTINGS, CiFailureSettingsChange, changedCiFailureSettings
- `ci-failure-task.ts`: COMMITS_LISTED_WITHOUT_A_PASS, MOST_COMMITS_LISTED, FailedCiJob, CiFailureCommit, CiFailureFacts, ciFailureTaskTitle, ciFailureDescription, asCode
- `ci-failure.fixtures.ts`: aCiFailure
- `ci-failure.ts`: CI_FAILURE_TASKS_IN_A_ROW, CiBranchGroup, CiRunOrder, CiFailureRun, isNewerRun, countedOn, failedSince, CiWorkflowStanding, newerRunOf, NO_CI_WORKFLOW_STANDING, afterPass, LastCiFailureTask, CiFailureDecision, decideCiFailure
- `ci-log-extract.ts`: CI_LOG_PER_JOB, CI_LOG_PER_TASK, CI_LOG_NOTICE, CiJobLog, ciLogExtract, asCiLogFile
- `ci-run-events.ts`: CiRunsChecked
- `ci-run.ts`: CiRunStatus, CiRunJobs, CiRunFacts, ensureRerunnable, isGoing, taskIdOf
- `command-run.ts`: CommandOutcome, CommandRun, filteredOutput, wholeOutputOf
- `entry-point.ts`: EntryPoint, GRADLE_WRAPPER, EntryPointTree, trimmedEntryPoint, sameEntryPoint, entryPointWords, pathInRepository, entryPointShapeProblems, entryPointProblems
- `environment-check-changes.ts`: EnvironmentCheckChange, startEnvironmentCheck, checkIdOf, progressEnvironmentCheck, finishEnvironmentCheck
- `environment-check-events.ts`: EnvironmentCheckStarted, EnvironmentCheckProgressed, EnvironmentCheckFinished
- `environment-check.ts`: CheckState, CheckedCommandRun, CheckedBase, WorktreeCheck, InstallCheck, CommandCheck, Check, EnvironmentCheckState, EnvironmentCheck
- `git-state-operation-events.ts`: GitStateOperationRecorded
- `git-state-operation-words.ts`: DiscardPlace, discardApprovalLines, releaseApprovalLines, detachApprovalLines, FastForwardCommits, FAST_FORWARD_SUBJECTS_SHOWN, fastForwardApprovalLines, gitStateOperationWords, allowedByConsultant
- `git-state-operation.ts`: GIT_STATE_OPERATION_KINDS, GitStateOperationKind, TaskGitStateOperationKind, GitStateOperationOutcome, DISCARD_PATHS_LIMIT, GitStateMadeBy, GitStateOperationAuthor, gitStateAuthorOf, GitStateSnapshot, GitStateOperationStart, GitStateOperationEnd, GitStateOperationRecord, NamedGitStateOperationRecord, FORMER_USER, userIdsOf, namedRecordOf, startedRecordOf, GIT_STATE_OPERATION_OUTCOME_WORDS, shortCommit, gitStateRefusals, TASK_BRANCH_PREFIX, INITIATIVE_BRANCH_PREFIX
- `git-state.ts`: UNCOMMITTED_PATHS_LIMIT, AHEAD_SUBJECTS_LIMIT, CheckoutKind, CheckoutPlace, AheadBehind, TargetStanding, BranchState, WorktreeHead, UncommittedPaths, WorktreeState, WorktreeLine, KeptRef, RepositoryRead, TaskGitStateRead, BranchGitStateRead, RepositoryWorktree, OwnCheckoutState, ProjectGitStateRead
- `issue-fixes.ts`: withFixes
- `issue-link-events.ts`: IssuesImported, IssueLinkChanged
- `issue-link.ts`: IssueImportedBy, IssueDropReason, ISSUE_WRITE_BACK_ACTIONS, IssueWriteBackAction, IssueLink, IssueWriteBackEntry, issueKindOf, startedComment, IssueDoneIn, doneComment, DuplicateOf, droppedComment, REOPENED_COMMENT
- `issue-settings.ts`: IssueUser, IssueSettings, DEFAULT_ISSUE_SETTINGS, IssueSettingsChange
- `kind-default-pipeline.ts`: TASK_KINDS, TaskKind, KindDefaultPipelines, NO_KIND_DEFAULT_PIPELINES, defaultPipelineFor, defaultPipelineOfKind
- `manual-workflow.ts`: WorkflowInputKind, WorkflowInput, ManualWorkflow, inputsToSend
- `merge-method.ts`: MERGE_METHODS, MergeMethod, RecommendedMergeMethod, recommendedMergeMethod
- `output-mask.ts`: SecretValue, MaskedChunks, OutputMask
- `pipeline-commands.ts`: PipelineCommands, defaultPipelineOwnerProblems, missingPipelineCommandsProblems, publishingPipelineOwnerProblems, namedByPublishingPipelineProblems, namedByDefaultPipelineProblems
- `project-changes.ts`: ProjectChange, ProjectChanges, asProjectChanges, CommandEdit, removedKeysOf, changeCommandsBy, commandEditsProblems, moveEngineLevels, addProject, changeInstallCommand, changePublishingLine, addCommand, changeCommand, removeCommand, changeInstallInputs, changeEnvironment, changeDeleteMergedBranches, changeAskWhenNotReportedMet, changePublishingMode, changeRunEnvironment, finishRunEnvironmentSetUp, androidVersionProblems, changeAndroidVersion, changeProjectLimit, renameProject, changeMark, changeImage, changeDefaultPipeline, changeKindDefaultPipeline, PublishingStage, changePipelineForPublishingABranch, changeIssueSettings, changeCiFailureSettings, changeSharedCache, changeFeatures, changeProjectEngine, useOwnStandIns, placeStandIn, removeStandIn, changeUseProjectSkills, changeProjectSkillUse
- `project-engine.ts`: ProjectEngineChange, projectEngineProblems, forceOfferedBy, sameProjectEngine, sameStandIns, sameDefault
- `project-environment.ts`: ProjectVariable, ProjectEnvironment, VariableEdit, ProjectEnvironmentEdit, ShownVariable, ShownEnvironment, UNCHANGED_ENVIRONMENT, SECRET_VALUE_MIN_LENGTH, editedEnvironment, shownEnvironment, trimmedEnvironment, environmentProblems, variableValueProblems, repeatedNameProblems, VARIABLE_NAME, variableNameProblem, sameEnvironment
- `project-events.ts`: ProjectAdded, ProjectInstallCommandChanged, ProjectBeforePublishingCommandChanged, ProjectAfterPublishingCommandChanged, ProjectCommandAdded, ProjectCommandChanged, ProjectCommandRemoved, ProjectInstallInputsChanged, ProjectEnvironmentChanged, ProjectDeleteMergedBranchesChanged, ProjectAskWhenNotReportedMetChanged, ProjectPublishingModeChanged, ProjectRunEnvironmentChanged, ProjectAndroidVersionChanged, ProjectLimitChanged, ProjectRenamed, ProjectMarkChanged, ProjectImageChanged, ProjectDefaultPipelineChanged, ProjectPipelineForPublishingABranchChanged, ProjectKindDefaultPipelineChanged, ProjectIssueSettingsChanged, ProjectCiFailureSettingsChanged, ProjectSharedCacheChanged, ProjectFeaturesChanged, ProjectEngineChanged, ProjectUseProjectSkillsChanged, ProjectSkillUseChanged, ProjectTestTargetsChanged, ProjectActionsChanged
- `project-features.ts`: PROJECT_FEATURES, ProjectFeature, ISSUES_FEATURE, ProjectFeatureEntry, PROJECT_FEATURE_REGISTRY, StoredProjectFeature, ProjectFeatureSwitches, ProjectFeatureStates, ProjectFeatureSource, isStoredFeature, featureSwitchesOfStored, isFeatureOn, featureStatesOf, switchedOffWords, FeatureSwitchedOff, changedFeatureSwitches, sameFeatureSwitches
- `project-image.ts`: PROJECT_IMAGE_KEYS, ProjectImageKey, PROJECT_IMAGE_PALETTES, ProjectImagePalette, ProjectImageMediaType, ProjectImage, ProjectImageVersions, NO_PROJECT_IMAGE, ProjectImageNotFound
- `project-not-found.ts`: ProjectNotFound
- `project-refused.ts`: ProjectRefused
- `project-setting-change.ts`: ProjectSetting, SettingChangeUser, SettingChangedBy, ProjectSettingChange, SettingChangeToRecord
- `project.fixtures.ts`: startingCommands, aNewProject, aProject
- `project.ts`: PROJECT_COMMAND_KINDS, ProjectCommandKind, ProjectCommandFields, ProjectCommand, INSTALL_COMMAND_KEY, STARTING_COMMANDS, PUBLISHING_MODES, PublishingMode, PUBLISHING_LINES, PublishingLine, PUBLISHING_LINE_NAMES, RUN_ENVIRONMENT_SETTINGS, RunEnvironmentSetting, RunEnvironmentAnswer, NAMED_MARK_COLOURS, ProjectMarkColour, ProjectMark, Project, PUBLISH_A_BRANCH_PIPELINE, PipelineForPublishingABranch, DEFAULT_PIPELINE_FOR_PUBLISHING_A_BRANCH, DEFAULT_PROJECT_LIMIT, PROJECT_LIMIT_MAX, ProjectEngineDefault, ModelEffort, ProjectEnginePerson, ProjectEngine, ProjectStandIns, NO_PROJECT_ENGINE, NewProject, trimmedNewProject, nameProblem, newProjectProblems, trimmedMark, markProblem, projectLimitProblem, commandOf, sameCommandFields, trimmedCommand, keyShapeProblem, commandKeyProblems, commandFieldsProblems, commandProblem, commandLineProblem, publishingLineProblem, isCommandSet, trimmedInstallInputs, installInputsProblems, isInsideTheRepository, projectIdFor, androidVersionWords
- `proposed-actions.ts`: ProposedAction, ProposedActions, ActionsToPropose, proposedFieldsOf, proposedActions, proposedActionsProblems, appliedActions
- `proposed-commands.ts`: ProposedValue, ProposedCommand, ProposedCommands, CommandsToPropose, proposedCommands, commandEditsOfProposed, removedCommandKeys, proposedCommandsProblems
- `proposed-test-targets.ts`: ProposedTestTargetFields, ProposedTestTarget, ProposedTestTargets, TestTargetsToPropose, proposedFieldsOf, proposedTestTargets, proposedTestTargetsProblems, appliedTargets
- `publication.ts`: CommitMessage, PublishTarget, Landing, RemoteBranch, BaseTakenIn, Publication, PublishingBranchPush, pushFailure, autoModePushFailure, baseMovedError, pullRequestBlockedError, noRemoteError
- `pull-request-events.ts`: PullRequestOpened, PullRequestEndedBy, onTheCodeHost, PullRequestMerged, PullRequestClosed, PullRequestReopened, PullRequestsChecked, PullRequestBranchPushed
- `pull-request-refused.ts`: PullRequestRefused, PullRequestNotFound
- `pull-request.ts`: PullRequestState, PullRequestChecks, PullRequestMergeable, PullRequestStatus, ListedCommits, PullRequest, OpenedPullRequestFields, openedPullRequest, taskIdOfBranch, needsStatus, StatusRead, withStatus, isOpen
- `repository-clone-events.ts`: RepositoryCloneStarted, RepositoryCloneProgressed, RepositoryCloneFinished
- `repository-clone.ts`: CloneProgress, RepositoryCloneOutcome, RepositoryClone, RepositoryCloneNotFound
- `resolve.ts`: ResolveStart, ResolveEnd, mergedBase, mergeMessage
- `setting-change-summaries.ts`: SettingChangeRecording, recordOf, INSTALL_CHANGED, SHARED_CACHE_CHANGED, INSTALL_INPUTS_CHANGED, COMMANDS_CHANGED, commandAddedSummary, commandChangedSummary, commandRemovedSummary, runEnvironmentSummary, androidVersionSummary, ciFailuresSummary, environmentSummary, testTargetsSummary, actionsSummary, pipelineForPublishingABranchSummary
- `shared-cache-setting.ts`: SharedCacheSetting, DEFAULT_SHARED_CACHE_SETTING, changedSharedCacheSetting
- `task-base.ts`: TaskBase, PublishBranchBase, ExistingBranchBase, FreshInitiativeBranch, FreshBase, ExistingBranchKind, ExistingBranchUnusable, InitiativeBranchUnusable, PullRequestBranchUnusable, initiativeBranchGone, initiativeBranchDiverged, initiativeBranchCheckedOut, chosenBranchGone, chosenBranchDiverged, chosenBranchCheckedOut, pullRequestBranchGone, pullRequestBranchDiverged, pullRequestBranchCheckedOut, sourceBranchGone, sourceBranchDiverged, sourceBranchCheckedOut, fastForwardBranchGone, fastForwardBranchDiverged, fastForwardBranchCheckedOut, testInstanceBranchNotFound, testInstanceBranchDiverged, existingBranchUnusable
- `test-instance-refused.ts`: RefusedInTestInstance, TestInstanceRefused, refuseInTestInstance
- `test-target.ts`: TEST_TARGET_KINDS, TestTargetKind, TEST_TARGET_KIND_NAMES, TEST_TARGET_NAME_LENGTH, TEST_TARGET_FIELDS, TestTargetField, DEFAULT_PORT_VARIABLE, TEST_TARGET_MEMORY_MEGABYTES, TestTargetSetter, TestTargetSetBy, TestTargetVariable, TestTargetSecret, TestTargetFields, RunTargetFields, InstallTargetFields, TestTarget, RunTestTarget, InstallTestTarget, EditedTestTargetSecret, EditedTestTarget, ShownTestTargetSecret, ShownTestTarget, testTargetLabel, fieldsOfKind, trimmedTestTarget, editedTestTargets, shownTestTargets, secretsWithoutValue, sameField, sameSecret, changedFields, setByAfter, sameTestTargets, testTargetProblems, DeviceForTarget, installTargetProblems
- `test-targets-chat-events.ts`: TestTargetsChatAsked
- `test-targets-chat.ts`: TestTargetsChatAsker, TestTargetsChat, TestTargetsChatState, TestTargetsChatProposal, TestTargetsChatThread, TestTargetsChatStanding, testTargetsChatStanding, testTargetsChatTitle, NOBODY_ONBOARDS_PROJECTS, TEST_TARGETS_PROPOSAL_OPEN
- `workstation-command-events.ts`: WorkstationCommandFinished
- `workstation-command-rules.ts`: SYSTEM_PACKAGE_MANAGERS, WorkstationCommandContext, workstationCommandProblems
- `workstation-command-run.ts`: WorkstationCommandRunRecord
- Tests: action.test.ts, ci-failure-settings.test.ts, ci-failure-task.test.ts, ci-failure.test.ts, ci-log-extract.test.ts, ci-run.test.ts, command-run.full.test.ts, entry-point.full.test.ts, environment-check-changes.full.test.ts, issue-fixes.test.ts, kind-default-pipeline.test.ts, manual-workflow.test.ts, merge-method.test.ts, output-mask.test.ts, project-changes.full.test.ts, project-changes.test.ts, project-environment.full.test.ts, project-features.test.ts, project.full.test.ts, proposed-commands.full.test.ts, proposed-test-targets.full.test.ts, publication.test.ts, setting-change-summaries.full.test.ts, shared-cache-setting.test.ts, test-target.full.test.ts, test-targets-chat.test.ts, workstation-command-rules.test.ts

### ports/

- `action-repository.fixtures.ts`: InMemoryActionRepository
- `action-repository.ts`: ActionRepository
- `ci-failure-repository.fixtures.ts`: CiFailureRepositoryForTests
- `ci-failure-repository.ts`: KeptWorkflowStanding, CiFailureRepository
- `code-host.fixtures.ts`: IssueForTests, IssueHostForTests
- `code-host.ts`: RepositoryOnHost, PullRequestRequest, OpenedPullRequest, PullRequestOnHost, CiRunOnHost, FailedJobOnHost, MergeMethodsOnHost, MergeRequest, MergedOnHost, CodeHostRefused, CodeHostChangedSince, CodeHost, IssueListing, IssueOnHost, IssueStateOnHost, FoundIssueOnHost, RefsOnHost, WorkflowStartRequest, RunsStartedByHandQuery
- `command-runner.ts`: CommandToRun, FinishedCommand, CommandRunner
- `environment-check-repository.ts`: EnvironmentCheckRepository
- `git-state-operation-repository.fixtures.ts`: InMemoryGitStateOperationRepository
- `git-state-operation-repository.ts`: GitStateOperationRepository
- `git.ts`: FolderInspection, WorktreeCheckout, NewWorktree, Upstream, LocalBranch, WorktreeGit, Head, ChangedFile, BranchChanges, NO_BRANCH_CHANGES, MergeStart, MergeConclusion, GitVariables, RemoteBranches, CLONE_REMOTE, CloneRequest, TreeEntry, TreePathKind, BranchTip, ListedWorktree, NamedRef, CommitsNotIn, ListedCommit, GIT_OUTPUT_LIMIT_BYTES, CommitTree, GitCommandFailed, Git
- `issue-link-repository.fixtures.ts`: IssueLinkRepositoryForTests
- `issue-link-repository.ts`: IssueLinkRepository
- `known-pipelines.ts`: KnownPipelines
- `project-image-files.ts`: ProjectImageFiles
- `project-repository.ts`: ProjectRepository
- `project-setting-change-repository.ts`: ProjectSettingChangeRepository
- `project-space-source.ts`: ProjectSpaceState, ProjectSpaceOfProject, ProjectSpaceSource
- `pull-request-repository.fixtures.ts`: PullRequestRepositoryForTests
- `pull-request-repository.ts`: PullRequestRepository
- `session-people-source.ts`: PersonCard, SessionPeopleSource
- `test-target-repository.ts`: TestTargetRepository
- `test-targets-chat-repository.ts`: TestTargetsChatRepository
- `user-names.fixtures.ts`: UserNamesForTests, UserNamesForTestsModule
- `user-names.ts`: UserNames
- `workstation-command-run-repository.ts`: WorkstationCommandRunRepository
