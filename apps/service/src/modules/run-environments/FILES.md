# Files of `apps/service/src/modules/run-environments`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.fixtures.ts`: NO_MASK, ScriptedAttachedProcess, ScriptedContainerRuntime, ScriptedExecution, KnownPeopleForTests, KnownPeopleForTestsModule, restartedTestbed, runEnvironmentsTestbed, taskIn, writeFiles, RunEnvironmentsTestbed, ComposeCommandLine, REAL_RUNTIME_TEST, realRuntimeMissing, DeviceHelperSource, DEFAULT_RUN_ENVIRONMENT_OPTIONS, IDLE_STOP_MS, officeLabels
- `run-environments.module.ts`: RunEnvironmentsModuleOptions, RunEnvironmentsModule

## adapters/compose/

- `compose-command-line.fixtures.ts`: REAL_RUNTIME_TEST, realRuntimeMissing, ContainerLimits, containerLimitsOf
- `compose-command-line.ts`: ComposeCommandLine, execArguments, volumeCopyArguments, volumeSizeArguments, attachArguments, userIdsArguments, userIdsFrom, publishedPortOf, buildArguments, runtimeEnvironmentOf
- Tests: compose-arguments.test.ts, compose-command-line.test.ts, device-helper-runtime.test.ts, hosted-services-runtime.test.ts, shared-cache-runtime.test.ts

## adapters/http/

- `project-build-cache.controller.ts`: ProjectBuildCacheController
- `project-run-environment-response.ts`: toProjectRunEnvironmentResponse
- `project-run-environments.controller.fixtures.ts`: newProjectIn, runEnvironmentOf
- `project-run-environments.controller.ts`: ProjectRunEnvironmentsController
- `project-shared-cache-response.ts`: toProjectSharedCacheResponse
- `project-shared-cache.controller.ts`: ProjectSharedCacheController
- `run-environment-office-actions.controller.ts`: RunEnvironmentOfficeActionsController
- `run-environment-office-limits-responses.ts`: toOptions, toResponse
- `run-environment-office-limits.controller.ts`: RunEnvironmentOfficeLimitsController
- `run-environment-refusals.filter.ts`: RunEnvironmentRefusalsFilter
- Tests: project-run-environments.controller.full.test.ts, project-run-environments.controller.test.ts, run-environment-office-limits.controller.test.ts

## adapters/office-actions/

- `run-environment-office-actions.ts`: RunEnvironmentOfficeActions
- Tests: run-environment-office-actions.test.ts

## adapters/postgres/

- `postgres-run-environment-settings.ts`: PostgresRunEnvironmentSettings
- `postgres-shared-cache-repository.ts`: PostgresSharedCacheRepository
- `run-environment-settings.schema.ts`: runEnvironmentSettings
- `shared-caches.schema.ts`: SharedCacheContentsColumn, SharedCacheFailureColumn, sharedCaches
- Tests: postgres-run-environment-settings.test.ts, postgres-shared-cache-repository.test.ts

## adapters/projects/

- `projects-devcontainer-services-registration.ts`: ProjectsDevcontainerServicesRegistration
- `projects-known-projects.ts`: ProjectsKnownProjects
- `projects-repository-files.ts`: ProjectsRepositoryFiles
- `projects-run-environment-switch-registration.ts`: ProjectsRunEnvironmentSwitchRegistration
- `projects-set-up-registration.ts`: ProjectsSetUpRegistration
- `projects-settings.ts`: ProjectsSettings, refusedInOurWords
- `projects-shared-cache-sources.ts`: ProjectsSharedCacheSources
- `projects-task-run-environments.ts`: ProjectsTaskRunEnvironments
- Tests: projects-task-run-environments-runtime.test.ts, projects-task-run-environments.full.test.ts, projects-task-run-environments.test.ts

## adapters/scripted/

- `scripted-container-runtime.ts`: NO_MASK, ScriptedExecution, ScriptedAttachedProcess, ScriptedContainerRuntime

## adapters/websocket/

- `run-environment-web-events.ts`: RunEnvironmentWebEvents

## adapters/work/

- `work-fire-alarm-signals.ts`: WorkFireAlarmSignals
- `work-set-up-tasks.ts`: WorkSetUpTasks

## application/

- `action-run-environments.ts`: ActionRunStart, FilledSharedCache, RunningActionEnvironment, ActionRunEnvironmentUse, ActionRunEnd, ActionRunEnvironments
- `build-caches.ts`: ProjectBuildCache, BuildCaches
- `checkout-hand-over.ts`: CheckoutToHandOver, CheckoutHandOver
- `compose-project-lifecycle.ts`: OfficeComposeProject, ComposeProjectLifecycle
- `definition-files.ts`: readDefinitionIn, readDefinitionWith, DefinitionWriting, writeDefinitionIn, imageInputsOf, ownFileIn
- `device-helper-files.ts`: DEVICE_HELPER_ARCHITECTURES, DeviceHelperArchitecture, DEVICE_HELPER_NOT_BUILT, DeviceHelperSource, DeviceHelperFiles
- `experiments-going-on.ts`: ExperimentsGoingOn
- `host-cores.ts`: HostCores
- `hosted-service-readiness.ts`: PortAnswers, HOSTED_READY_TIMEOUT_MS, HostedServiceReadinessOptions, HostedServiceReadiness, tcpAnswers
- `hosted-services.ts`: HostedServiceStart, TestBuildStart, TestBuildEnd, TestInstallStart, TestInstallEnvironment, HostedService, HostedServices
- `pairing-environments.ts`: PairingEnvironmentStart, PairingEnvironment, PairingEnvironments
- `project-run-environments.ts`: ProjectRunEnvironment, RunEnvironmentSetUp, ProjectRunEnvironments
- `run-environment-command-variables.ts`: CommandVariable, CommandVariableSource, RunEnvironmentCommandVariables
- `run-environment-definitions.ts`: DefinitionCommit, RunEnvironmentDefinitions
- `run-environment-folders.ts`: RunEnvironmentFolders
- `run-environment-images.ts`: RunEnvironmentImages, note
- `run-environment-office-limits.ts`: OfficeLimitsOnThisComputer, RunEnvironmentOfficeLimits
- `run-environment-room.ts`: RunEnvironmentRoom
- `run-environment-slots.ts`: RunEnvironmentSlots
- `run-environments.fixtures.ts`: KnownTasksForTests, KnownProjectsForTests, SetUpTasksForTests, RunEnvironmentsTestbed, runEnvironmentsTestbed, restartedTestbed, writeFiles, taskIn
- `run-environments.ts`: NO_VALID_DEFINITION, NO_VALID_EXPERIMENT_DEFINITION, SlotOptions, RunEnvironmentCommand, StageRunsFile, STAGE_RUNS_NOT_MOUNTED, CommandEnd, RunEnvironments, RunEnvironmentAttachment
- `runtime-steps.ts`: RunEnvironmentAttachment, refusingOnRuntimeFailure, attachedIn
- `service-owner.ts`: ServiceOwner, serviceOwnerOf
- `shared-cache-copies.ts`: SharedCacheCopyTarget, SharedCacheCopies
- `shared-cache-fills.ts`: DUE_CHECK_INTERVAL_MS, DUE_CHECK_JOB, SharedCacheFillState, ProjectSharedCacheState, SharedCacheFills
- Tests: action-run-environments.test.ts, build-caches.test.ts, compose-project-lifecycle.test.ts, definition-files.test.ts, device-helper-files.test.ts, hosted-services-build.test.ts, hosted-services-install.test.ts, hosted-services.test.ts, pairing-environments.test.ts, project-run-environments.test.ts, run-environment-definitions.test.ts, run-environment-slots.full.test.ts, run-environments-attach.test.ts, run-environments.full.test.ts, run-environments.test.ts, shared-cache-copies.test.ts, shared-cache-fills.test.ts

## domain/

- `jsonc.ts`: parseJsonc
- `run-environment-definition.ts`: DEFINITION_FOLDER, DEFINITION_FILE, SHARED_CACHE_LABEL, ServiceImage, RunEnvironmentDefinition, DevcontainerSettings, ComposeFileText, Reading, DefinitionFileText, DefinitionReading, DefinitionStatus, definitionStatusOf, definitionProblemsOf, readDevcontainer, readDefinition, DefinitionFile, definitionFilePathOf
- `run-environment-events.ts`: RunEnvironmentCreated, RunEnvironmentStarted, RunEnvironmentStopped, RunEnvironmentRemoved, RunEnvironmentImageBuilt, RunEnvironmentSettingsChanged, SharedCacheChanged
- `run-environment-image.ts`: KeyedFile, ImageInputs, INSTALL_FOLDER, INSTALL_INPUTS_FOLDER, imageKeyOf, imageNameOf, baseImageNameOf, installDockerfile, installSecrets
- `run-environment-refused.ts`: RunEnvironmentRefused
- `run-environment-setting-refused.ts`: RunEnvironmentSettingRefused, RunEnvironmentProjectNotFound
- `run-environment.ts`: InstallVariable, ImageSource, TaskInWorktree, CommandEnvironment, CpuLimitChoice, CpuLimit, RunEnvironmentLimits, CORES_LEFT_FOR_THE_HOST, OTHER_SERVICES_CPUS, AutomaticCpus, automaticCpusOf, serviceCpusOf, cpuLimitProblemOf, RunEnvironmentOptions, DEFAULT_RUN_ENVIRONMENT_OPTIONS, IDLE_STOP_MS, LABEL, Labels, instanceIdOf, officeLabels, taskLabels, composeProjectNameOf, composeOverrideOf, testInstanceLabels, hostedProjectNameOf, HostedRun, TEST_INSTANCE_VARIABLE, hostedOverrideOf, TestBuildRun, BUILD_CACHE_FOLDER, BUILD_CACHE_VARIABLES, BUILD_CACHE_OWNERSHIP_SCRIPT, BUILD_CACHE_FOLDERS, buildCacheVolumeOf, buildCacheVolumePrefix, buildCacheLabels, buildOverrideOf, TestInstallRun, TEST_BUILD_FILES_MOUNT, installOverrideOf, actionRunLabels, actionRunProjectNameOf, ActionRunMounts, actionRunOverrideOf, pairingLabels, pairingProjectNameOf, PairingRun, pairingOverrideOf, projectVariableNameProblems, EntryPointCommand, CommandEntryPoint, HostedEntryPoint, entryPointCommandOf, entryPointScript, commandBeforeScript, TaskMounts, worktreeGitFileText, DEVICE_HELPER_MOUNT, carrierOf, commandVariables, CommandScriptOptions, FileOwnerIds, ROOT_USER, HAND_BACK_TIMEOUT_MS, fileOwnerIdsOf, commandScript, handBackScript
- `shared-cache.ts`: SharedCacheContents, SharedCacheFailure, SharedCache, sharedCacheVolumePrefix, sharedCacheVolumeOf, sharedCacheLabels
- Tests: hosted-override.test.ts, jsonc.full.test.ts, run-environment-definition.full.test.ts, run-environment-image.full.test.ts, run-environment.full.test.ts, shared-cache-label.test.ts

## ports/

- `container-runtime.ts`: ImageBuild, ComposeProject, Removal, StreamedOutputMask, Execution, Attachment, AttachedProcess, ExecutionEnd, VolumeCopy, ResourceKind, LabelledResource, LabelledImage, ContainerRuntime, ContainerRuntimeFailed
- `fire-alarm-signals.ts`: FireAlarmSignals
- `known-people.fixtures.ts`: KnownPeopleForTests, KnownPeopleForTestsModule
- `known-people.ts`: KnownPerson, KnownPeople
- `known-projects.ts`: KnownProjects
- `known-tasks.ts`: KnownTask, KnownTasks
- `project-settings.ts`: RunEnvironmentSetting, ProjectSetting, ProjectSettings
- `repository-files.ts`: RepositoryFiles
- `run-environment-settings.fixtures.ts`: RunEnvironmentSettingsForTests
- `run-environment-settings.ts`: RunEnvironmentSettings
- `set-up-tasks.ts`: SetUpTask, SetUpTasks
- `shared-cache-repository.fixtures.ts`: SharedCacheRepositoryForTests
- `shared-cache-repository.ts`: SharedCacheRepository
- `shared-cache-sources.ts`: SharedCacheSources
