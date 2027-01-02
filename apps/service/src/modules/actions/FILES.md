# Files of `apps/service/src/modules/actions`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `actions.fixtures.ts`: ANN, BOB, DEPLOY_SECRET, PIXEL_ID, MAIN_TIP, FIX_TIP, DEFINITION, NoCommandRunEnvironments, ActionsTestbed, actionsTestbed
- `actions.module.ts`: ActionsModuleOptions, ActionsModule
- Tests: actions.test.ts

## adapters/devices/

- `devices-action-devices.ts`: DevicesActionDevices

## adapters/events/

- `domain-event-signals.ts`: DomainEventSignals

## adapters/http/

- `action-run-refusals.filter.ts`: ActionRunRefusalsFilter
- `action-runs.controller.ts`: ActionRunsController, actionRunResponse
- `action-settings-office-actions.controller.ts`: ActionSettingsOfficeActionsController
- `action-settings.controller.ts`: ActionSettingsController

## adapters/office-actions/

- `action-settings-office-actions.ts`: ActionSettingsOfficeActions
- Tests: action-settings-office-actions.test.ts

## adapters/postgres/

- `actions.schema.ts`: actionRuns, actionSettings
- `postgres-action-run-repository.ts`: PostgresActionRunRepository
- `postgres-action-settings.ts`: PostgresActionSettings

## adapters/projects/

- `action-last-runs-registration.ts`: ActionLastRunsRegistration
- `projects-action-projects.ts`: ProjectsActionProjects
- `projects-workflow-host.ts`: ProjectsWorkflowHost
- `translated.ts`: translated

## adapters/run-environments/

- `run-environments-command-runs.ts`: RunEnvironmentsCommandRuns

## adapters/test-instances/

- `test-instances-action-runs.ts`: TestInstancesActionRuns

## adapters/websocket/

- `action-run-web-events.ts`: ActionRunWebEvents

## adapters/work/

- `work-action-sources.ts`: WorkActionSources

## application/

- `action-limits.ts`: ActionLimits
- `action-run-logs.ts`: LineMask, ActionRunLogs
- `action-run-reactions.ts`: ActionRunReactions
- `action-run-records.ts`: ActionRunRecords
- `action-runs.ts`: ActionRunSource, ActionRunStart, ActionRunSourceTip, ActionRunLogRead, ActionRunHistory, RunningCommandRun, LastActionRun, ActionRuns
- `command-runs.ts`: CommandRunDevice, CommandRuns
- `runs-in-background.ts`: RunsInBackground
- `workflow-runs.ts`: WorkflowRuns

## domain/

- `action-run-events.ts`: ActionRunStarted, ActionRunStateChanged, ActionRunChanged, ActionRunsRemoved, ActionSettingsChanged
- `action-run-refused.ts`: ActionRunRefused, ActionRunNotFound
- `action-run-words.ts`: IN_A_TEST_INSTANCE, FIRE_ALARM_ON, WORKFLOW_HAS_NO_STOP, runningAlready, actionsAtOnceFull, notFromTheBaseBranch, noConfirmedCommit, movedSinceYouLooked, notOnTheRemote, noSuchTask, taskOfAnotherProject, taskHasNoBranch, taskEnded, noSuchInitiative, initiativeNotActive, initiativeHasNoBranch, commandsGone, targetGone, ranOutOfTime, exitCodeWords, couldNotRun, didNotShow, deviceNeedsRunEnvironmentOn, deviceGone, deviceInUseBy, deviceLetGoOf
- `action-run.ts`: ActionRunKind, CommandRunState, TestTargetRunState, WorkflowRunState, CiRunState, ActionRunStatus, ActionRunOutcome, ActionRunUser, ActionRunRanFrom, ActionRunCiRun, ActionRunStopReason, ActionRun, KEPT_RUNS, WORKFLOW_SHOW_MS, WORKFLOW_SHOW_POLL_MS, WORKFLOW_FOLLOW_POLL_MS, isRunning, testTargetOutcomeOf, workflowOutcomeOf, NewActionRun, startedRun, failedRun, succeededRun, stoppedRun, testTargetMoved, withCommit, workflowAsked, workflowFollowed, shortCommit, movedAsItStarted, stopWords, runName, runsPastTheKept, sinceWords, stateWords
- `action-settings.ts`: ActionSettings, ACTIONS_AT_ONCE_BOUNDS, DEFAULT_ACTION_SETTINGS, settingsProblems
- Tests: action-run.test.ts

## ports/

- `action-devices.ts`: ActionDevice, ActionDeviceHoldRequest, ActionDeviceHold, ActionDeviceHoldDisconnected, ActionDevices
- `action-projects.ts`: RunProject, RunAction, RunVariable, RunEnvironmentVariables, RunMask, CommandRunSettings, WorkstationRunEnd, ActionProjects
- `action-run-repository.ts`: ActionRunChange, ActionRunningAlready, ActionRunRepository
- `action-run-signals.ts`: ActionRunSignals
- `action-settings-store.ts`: ActionSettingsStore
- `action-sources.ts`: SourceTask, SourceInitiative, ActionSources
- `action-test-instances.ts`: RunTestInstance, TestInstanceMove, ActionTestInstances
- `action-workflow-host.ts`: HostCiRun, ActionWorkflowHost
- `actions-ports.fixtures.ts`: ActionRunRepositoryForTests, ActionSettingsForTests, CommandForTests, ProjectForTests, maskOf, ActionProjectsForTests, ActionSourcesForTests, ActionTestInstancesForTests, ActionWorkflowHostForTests, ActionRunSignalsForTests, HoldForTests, ActionDevicesForTests
- `command-run-environments.ts`: RunInEnvironment, RunInEnvironmentEnd, CommandRunEnvironments
