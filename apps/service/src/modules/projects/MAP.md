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

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: BaseCheckouts, BranchDeletions, BranchPublicationChecks, CiFailures, CiRunWatch, EngineLevelsChecks, EnvironmentChecks, GitStateOperations, GitStates, InitiativeBranches, ProjectRecords, ProjectService, ProjectSpaceOfProject, ProjectSpaceRegistry, ProjectsFromRepositories, ProjectsModule, PullRequestRecords, TaskWorktrees
- `apps/service/src/modules/actions`: Action, ActionCiRun, ActionLastRuns, ActionRunCheckouts, ActionRunSettings, ActionWorkflows, ProjectActionsChanged, ProjectFeaturesChanged, ProjectNotFound, ProjectRefused, TestTargets
- `apps/service/src/modules/activity`: CiRunsChecked, EnvironmentCheckFinished, EnvironmentCheckStarted
- `apps/service/src/modules/conversations`: ActingUser, Action, ActionFields, CommandEdit, DEFAULT_PORT_VARIABLE, EditedTestTarget, EnvironmentCheck, EnvironmentChecks, NewProject, PUBLISH_A_BRANCH_PIPELINE, PersonCard, ProjectActions, ProjectCommandFields, ProjectFeatureSwitches, ProjectNotFound, ProjectRefused, ProjectService, ProposedActions, ProposedCommands, ProposedTestTargetFields, ProposedTestTargets, RunEnvironmentSwitchRegistry, SessionPeople, SessionPeopleSource, SettingChangedBy, TestTarget, TestTargets, TestTargetsChatThread, TestTargetsChatThreadStart, TestTargetsChatThreads, WorkstationCommandRunRecord, WorkstationCommands, androidVersionWords, commandEditsOfProposed, isFeatureOn, switchedOffWords
- `apps/service/src/modules/devices`: FeatureSwitchedOff, InstalledAndroidVersions, PairingDefinitionExports, ProjectDeviceLine, ProjectDeviceLines, ProjectFeatures, ProjectFeaturesChanged, ProjectNotFound, ProjectRefused, ProjectRunEnvironmentChanged, ProjectService, TaskWorktrees
- `apps/service/src/modules/experiments`: CommittedFiles, ExperimentWorktrees, FinalCheckCheckouts, ProjectNotFound, ProjectService, SessionPeople
- `apps/service/src/modules/installed-apps`: NOBODY_ONBOARDS_PROJECTS, ProjectService
- `apps/service/src/modules/notifications`: CI_FAILURE_TASKS_IN_A_ROW, CiFailureLimitReached, CiFailureNotTheCodes, PullRequestClosed, PullRequestMerged, PullRequestOpened, PullRequestReopened, PullRequestsChecked
- `apps/service/src/modules/routines`: CommitPages, ProjectNotFound, ProjectRoutineLines, ProjectService, SessionPeople, SettingChangedBy, TaskWorktrees, recordSettingChange
- `apps/service/src/modules/run-environments`: ActedBy, CommittedFiles, DevcontainerServices, FinishedCommand, ProjectNotFound, ProjectRefused, ProjectService, ProjectSharedCacheChanged, RunEnvironmentSetUpRegistry, RunEnvironmentSwitchRegistry, STAGE_RUNS_FILE_VARIABLE, SettingChangedBy, SharedCacheFillSource, SharedCacheFillSources, TaskInRunEnvironment, TaskRunEnvironmentCommand, TaskRunEnvironmentRunner, TaskRunEnvironments
- `apps/service/src/modules/shelf-tools`: ProjectService
- `apps/service/src/modules/test-instances`: OutputMask, ProjectFeatures, ProjectFeaturesChanged, ProjectNotFound, ProjectRefused, ProjectService, RunTargetLaunchSettings, TestInstanceCheckouts, TestTargets
- `apps/service/src/modules/work`: BranchGitStateRead, BranchState, CheckoutKind, CheckoutPlace, CiFailureTaskMaker, CiFailureTaskStanding, CiFailureTasks, FORMER_USER, GitStateOperationAuthor, GitStateOperationEnd, GitStateOperationRecord, GitStateSnapshot, IssueDropReason, IssueTasks, IssueWriteBack, NamedGitStateOperationRecord, NewCiFailureTask, NewIssueTask, NewProject, ProjectDeleteMergedBranchesChanged, ProjectFeatureSwitches, ProjectGitStateRead, ProjectLimitChanged, ProjectNotFound, ProjectRefused, PullRequestClosed, PullRequestEndedBy, PullRequestMerged, PullRequestReopened, RepositoryWorktree, TaskBase, TaskBases, TaskGitStateOperationKind, TaskGitStateRead, TestTargetsSetUpTasks, UncommittedPaths, WorktreeHead, WorktreeLine, allowedByConsultant, discardApprovalLines, gitStateOperationWords, releaseApprovalLines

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

[FILES.md](FILES.md) lists every file with what it exports.
