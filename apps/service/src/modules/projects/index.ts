export { BaseCheckouts, type BaseCheckout } from "./application/base-checkouts.js";
export { BranchDeletions } from "./application/branch-deletions.js";
export {
  BranchPublicationChecks,
  type BranchPublicationChoices,
  type BranchPublicationRequest,
} from "./application/branch-publication-checks.js";
export { CommitPages } from "./application/commit-pages.js";
export { CommittedFiles } from "./application/committed-files.js";
export {
  InitiativeBranches,
  type InitiativeBranchMaking,
} from "./application/initiative-branches.js";
export { ProjectFeatures } from "./application/project-features.js";
export { ProjectRecords } from "./application/project-records.js";
export {
  ProjectDeviceLines,
  type ProjectDeviceLine,
  type ProjectDeviceLister,
} from "./application/project-device-lines.js";
export {
  InstalledAndroidVersions,
  type InstalledAndroidVersionLister,
} from "./application/installed-android-versions.js";
export {
  ProjectRoutineLines,
  type ProjectRoutineLine,
  type ProjectRoutineLister,
} from "./application/project-routine-lines.js";
export { ProjectService } from "./application/project-service.js";
export { recordSettingChange } from "./adapters/postgres/postgres-project-setting-change-repository.js";
export { ProjectSettingChanges } from "./application/project-setting-changes.js";
export type {
  ProjectSetting,
  ProjectSettingChange,
  SettingChangedBy,
  SettingChangeUser,
} from "./domain/project-setting-change.js";
export { PullRequestRecords } from "./application/pull-request-records.js";
export type { PullRequest } from "./domain/pull-request.js";
export {
  EngineLevelsChecks,
  type EngineLevelsCheck,
  type EngineLevelsSave,
} from "./application/engine-levels-checks.js";
export {
  RunEnvironmentSetUpRegistry,
  type RunEnvironmentSetUp,
} from "./application/run-environment-set-up-registry.js";
export { SessionPeople } from "./application/session-people.js";
export { ProjectSpaceRegistry } from "./application/project-space-registry.js";
export {
  ProjectSpaceSource,
  type ProjectSpaceOfProject,
  type ProjectSpaceState,
} from "./ports/project-space-source.js";
export type { PersonCard, SessionPeopleSource } from "./ports/session-people-source.js";
export type { ActedBy, ActingPerson, ActingUser } from "./domain/acted-by.js";
export {
  RunEnvironmentSwitchRegistry,
  type RunEnvironmentSwitch,
} from "./application/run-environment-switch-registry.js";
export {
  DevcontainerServices,
  type DevcontainerServicesReader,
} from "./application/devcontainer-services.js";
export {
  TestTargets,
  type InstallTargetLaunchSettings,
  type RunTargetLaunchSettings,
  type TestTargetCommandBefore,
  type TestTargetLaunchSettings,
} from "./application/test-targets.js";
export {
  TestTargetsChatThreads,
  type TestTargetsChatThreadSource,
  type TestTargetsChatThreadStart,
} from "./application/test-targets-chat-threads.js";
export { NOBODY_ONBOARDS_PROJECTS } from "./domain/test-targets-chat.js";
export type { TestTargetsChatProposal, TestTargetsChatThread } from "./domain/test-targets-chat.js";
export {
  TestTargetsSetUpTasks,
  type TestTargetsSetUpTask,
  type TestTargetsSetUpTaskLookup,
} from "./application/test-targets-set-up-tasks.js";
export {
  TestInstanceCheckouts,
  type WorkstationBuild,
  type WorkstationBuildEnd,
} from "./application/test-instance-checkouts.js";
export {
  PairingDefinitionExports,
  type ExportedDefinition,
} from "./application/pairing-definition-exports.js";
export {
  DEFAULT_PORT_VARIABLE,
  type EditedTestTarget,
  type InstallTestTarget,
  type RunTestTarget,
  type TestTarget,
  type TestTargetField,
  type TestTargetSetter,
} from "./domain/test-target.js";
export type { EntryPoint } from "./domain/entry-point.js";
export { ProjectActions } from "./application/project-actions.js";
export {
  ActionLastRuns,
  type ActionLastRun,
  type ActionLastRunReader,
} from "./application/action-last-runs.js";
export {
  ActionRunCheckouts,
  type ActionRunCommandEnd,
  type ActionRunCommandLine,
  type ActionRunTip,
  type ActionRunVariable,
  type WorkstationActionRun,
} from "./application/action-run-checkouts.js";
export {
  ExperimentWorktrees,
  type ExperimentCommand,
  type ExperimentCommandEnd,
  type ExperimentInProject,
  type ExperimentVersion,
  type FitOnBase,
} from "./application/experiment-worktrees.js";
export {
  FinalCheckCheckouts,
  type FinalCheckCommand,
  type FinalCheckRun,
} from "./application/final-check-checkouts.js";
export {
  SharedCacheFillSources,
  type SharedCacheFillSource,
} from "./application/shared-cache-fill-sources.js";
export {
  ActionRunSettings,
  type ActionRunProject,
  type ProjectCommandRunSettings,
} from "./application/action-run-settings.js";
export {
  ActionWorkflows,
  type ActionCiRun,
  type ActionWorkflowStart,
} from "./application/action-workflows.js";
export type { CiRunStatus } from "./domain/ci-run.js";
export type { CommandOutcome } from "./domain/command-run.js";
export type { ProjectEnvironment, ProjectVariable } from "./domain/project-environment.js";
export type {
  Action,
  ActionField,
  ActionFields,
  ActionKind,
  ActionSetter,
  ProjectCommandActionSettings,
  TestTargetActionSettings,
  WorkflowActionSettings,
} from "./domain/action.js";
export { ACTION_TIME_LIMIT_MINUTES, ACTION_RESERVED_VARIABLES } from "./domain/action.js";
export type {
  ActionsToPropose,
  ProposedAction,
  ProposedActions,
} from "./domain/proposed-actions.js";
export type {
  ProposedTestTarget,
  ProposedTestTargetFields,
  ProposedTestTargets,
  TestTargetsToPropose,
} from "./domain/proposed-test-targets.js";
export { ProjectsFromRepositories } from "./application/projects-from-repositories.js";
export {
  STAGE_RUNS_FILE_VARIABLE,
  TaskRunEnvironments,
  type CommandWait,
  type TaskRunEnvironmentCommand,
  type TaskInRunEnvironment,
  type TaskRunEnvironmentRunner,
  type RunEnvironmentInstall,
} from "./application/task-run-environments.js";
export type { FinishedCommand } from "./ports/command-runner.js";
export { OutputMask, type SecretValue } from "./domain/output-mask.js";
export { TaskWorktrees, type SessionWorktree } from "./application/task-worktrees.js";
export type { BranchCheckout } from "./application/worktrees.js";
export { TaskBases, type TaskBaseLookup } from "./application/task-bases.js";
export { IssueTasks, type IssueTaskCreator, type NewIssueTask } from "./application/issue-tasks.js";
export {
  CiFailureTasks,
  type CiFailureTaskMaker,
  type CiFailureTaskStanding,
  type NewCiFailureTask,
} from "./application/ci-failure-tasks.js";
export { CiFailures, type CiFailuresOfTask } from "./application/ci-failures.js";
export {
  CiFailureLimitReached,
  CiFailureNotTheCodes,
  CiFailuresChanged,
} from "./domain/ci-failure-events.js";
export type { CiFailure, NotTheCodes } from "./domain/ci-failure-record.js";
export { CI_FAILURE_TASKS_IN_A_ROW } from "./domain/ci-failure.js";
export { IssueWriteBack } from "./application/issue-write-back.js";
export type { IssueDropReason } from "./domain/issue-link.js";
export type { IssueUser } from "./domain/issue-settings.js";
export type { TaskBase } from "./domain/task-base.js";
export { GitStates } from "./application/git-states.js";
export {
  AHEAD_SUBJECTS_LIMIT,
  UNCOMMITTED_PATHS_LIMIT,
  type AheadBehind,
  type BranchGitStateRead,
  type BranchState,
  type CheckoutKind,
  type CheckoutPlace,
  type KeptRef,
  type OwnCheckoutState,
  type ProjectGitStateRead,
  type RepositoryRead,
  type RepositoryWorktree,
  type TargetStanding,
  type TaskGitStateRead,
  type UncommittedPaths,
  type WorktreeHead,
  type WorktreeLine,
  type WorktreeState,
} from "./domain/git-state.js";
export {
  GitStateOperations,
  type DetachOfficeCloneInput,
  type DiscardChangesInput,
  type FastForwardBranchInput,
  type GitStateOperationAnswer,
  type GitStateOperationRequest,
  type ReleaseWorktreeInput,
  type TaskGitStateOperationRecordStart,
} from "./application/git-state-operations.js";
export {
  DISCARD_PATHS_LIMIT,
  FORMER_USER,
  GIT_STATE_OPERATION_KINDS,
  GIT_STATE_OPERATION_OUTCOME_WORDS,
  gitStateAuthorOf,
  type GitStateMadeBy,
  type GitStateOperationAuthor,
  type GitStateOperationEnd,
  type GitStateOperationKind,
  type GitStateOperationOutcome,
  type GitStateOperationRecord,
  type GitStateSnapshot,
  type NamedGitStateOperationRecord,
  type TaskGitStateOperationKind,
} from "./domain/git-state-operation.js";
export { GitStateOperationRecorded } from "./domain/git-state-operation-events.js";
export {
  allowedByConsultant,
  discardApprovalLines,
  gitStateOperationWords,
  releaseApprovalLines,
} from "./domain/git-state-operation-words.js";
export type { PublishingBranchPush } from "./domain/publication.js";
export { WorkstationCommandFinished } from "./domain/workstation-command-events.js";
export type { WorkstationCommandRunRecord } from "./domain/workstation-command-run.js";
export {
  WorkstationCommands,
  type WorkstationCommandRequest,
} from "./application/workstation-commands.js";
export {
  EnvironmentCheckFinished,
  EnvironmentCheckProgressed,
  EnvironmentCheckStarted,
} from "./domain/environment-check-events.js";
export {
  ProjectAdded,
  ProjectAfterPublishingCommandChanged,
  ProjectBeforePublishingCommandChanged,
  ProjectCommandAdded,
  ProjectCommandChanged,
  ProjectCommandRemoved,
  ProjectDefaultPipelineChanged,
  ProjectEngineChanged,
  ProjectEnvironmentChanged,
  ProjectImageChanged,
  ProjectInstallCommandChanged,
  ProjectInstallInputsChanged,
  ProjectSharedCacheChanged,
  ProjectLimitChanged,
  ProjectMarkChanged,
  ProjectRenamed,
  ProjectPipelineForPublishingABranchChanged,
  ProjectPublishingModeChanged,
  ProjectDeleteMergedBranchesChanged,
  ProjectRunEnvironmentChanged,
  ProjectAndroidVersionChanged,
  ProjectSkillUseChanged,
  ProjectTestTargetsChanged,
  ProjectActionsChanged,
  ProjectUseProjectSkillsChanged,
  ProjectFeaturesChanged,
} from "./domain/project-events.js";
export { PUBLISH_A_BRANCH_PIPELINE, androidVersionWords } from "./domain/project.js";
export type {
  NewProject,
  ProjectCommand,
  ProjectCommandFields,
  ProjectCommandKind,
  ModelEffort,
  ProjectEngine,
  ProjectEngineDefault,
  ProjectEnginePerson,
  ProjectStandIns,
  RunEnvironmentAnswer,
  RunEnvironmentSetting,
} from "./domain/project.js";
export {
  EnvironmentChecks,
  type AwaitedEnvironmentCheckOptions,
  type EnvironmentCheckOptions,
} from "./application/environment-checks.js";
export { CiRunWatch, type CiRun, type CiRunList } from "./application/ci-run-watch.js";
export { PullRequestWatch, type PullRequestList } from "./application/pull-request-watch.js";
export type { EnvironmentCheck } from "./domain/environment-check.js";
export { CiRunsChecked } from "./domain/ci-run-events.js";
export {
  PullRequestClosed,
  PullRequestsChecked,
  PullRequestMerged,
  PullRequestOpened,
  PullRequestReopened,
  type PullRequestEndedBy,
} from "./domain/pull-request-events.js";
export type { MergeMethod } from "./domain/merge-method.js";
export { ProjectNotFound } from "./domain/project-not-found.js";
export { ProjectRefused } from "./domain/project-refused.js";
export {
  FeatureSwitchedOff,
  PROJECT_FEATURES,
  isFeatureOn,
  switchedOffWords,
  type ProjectFeature,
  type ProjectFeatureStates,
  type ProjectFeatureSwitches,
} from "./domain/project-features.js";
export { TestInstanceRefused, type RefusedInTestInstance } from "./domain/test-instance-refused.js";
export { commandEditsProblems, type CommandEdit } from "./domain/project-changes.js";
export {
  commandEditsOfProposed,
  proposedCommands,
  type CommandsToPropose,
  type ProposedCommand,
  type ProposedCommands,
} from "./domain/proposed-commands.js";
export { ProjectsModule } from "./projects.module.js";
