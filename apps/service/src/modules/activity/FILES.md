# Files of `apps/service/src/modules/activity`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `activity.module.ts`: ActivityModuleOptions, ActivityModule

## adapters/http/

- `activity-responses.ts`: toActivityResponse
- `activity.controller.ts`: ActivityController
- Tests: activity.controller.test.ts

## adapters/postgres/

- `activity.schema.ts`: activitySeen

## adapters/websocket/

- `activity-web-events.ts`: ActivityWebEvents

## application/

- `activity-service.ts`: ActivityService
- Tests: activity-service.full.test.ts

## domain/

- `activity-events.ts`: ActivityChanged
- `activity.ts`: ActivityTask, StartedActivityTask, ActivityStage, isOffBoard, ActivityOffBoardTask, ActivityTestInstance, ActivityActionRun, ActivityBackgroundRun, ActivityCiRun, ActivityEnvironmentCheck, ActivityDevice, ActivityTurn, ActivitySessionSubject, ActivityThreadSession, ActivityParts, ActivityLink, ActivityItem, ActivitySession, ActivitySubject, SubjectActivity, Activity, activityOf
- Tests: activity.test.ts

## ports/

- `activity-action-runs.ts`: ActivityActionRuns
- `activity-background-runs.ts`: ActivityBackgroundRuns
- `activity-ci-runs.ts`: ActivityCiRuns
- `activity-decisions.ts`: ActivityDecisions
- `activity-devices.ts`: ActivityDevices
- `activity-environment-checks.ts`: ActivityEnvironmentChecks
- `activity-initiatives.ts`: ActivityInitiatives
- `activity-off-board-tasks.ts`: ActivityOffBoardTasks
- `activity-ports.fixtures.ts`: ActivityTasksForTests, ActivityInitiativesForTests, ActivitySessionsForTests, ActivityStagesForTests, ActivityDecisionsForTests, ActivityOffBoardTasksForTests, ActivityTestInstancesForTests, ActivityActionRunsForTests, ActivityBackgroundRunsForTests, ActivityCiRunsForTests, ActivityEnvironmentChecksForTests, ActivityDevicesForTests, ActivityPortsForTestsModule, ACTIVITY_PORTS_FOR_TESTS, activityTask
- `activity-sessions.ts`: ActivitySessions
- `activity-stages.ts`: ActivityStages
- `activity-tasks.ts`: ActivityTasks
- `activity-test-instances.ts`: ActivityTestInstances
