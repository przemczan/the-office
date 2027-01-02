# Files of `apps/service/src/modules/routines`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.domain.ts`: atTimeOfDay, isTimeOfDay, weekdayOf, TimeOfDay, Weekday
- `routines.fixtures.ts`: CAPPED_ENGINE, UNCAPPED_ENGINE, RoutineProjectsStandIn, RoutinePipelinesStandIn, RoutineFindingTasksStandIn, RoutineRunTasksStandIn
- `routines.module.ts`: RoutinesModuleOptions, RoutinesModule

## adapters/

- `office-time-zone.ts`: officeTimeZone
- `routine-words.ts`: PUBLISHING_WORDS, FINDING_HOW_WORDS, FINDING_STATE_WORDS, onOffWords, usageCapWords, RoutineToWord, runStartWords, resultWords, routineLine, routineRecord

## adapters/conversations/

- `brief-routine-registration.ts`: BriefRoutineRegistration

## adapters/http/

- `routine-office-actions.controller.ts`: RoutineOfficeActionsController
- `routine-refusals.filter.ts`: RoutineRefusalsFilter
- `routine-responses.ts`: routineResponse, routineRunResponse, taskRoutineFindingResponse, routineEngineResponse
- `routines.controller.ts`: RoutinesController

## adapters/office-actions/

- `routine-office-actions.ts`: RoutineOfficeActions
- `routine-tool-answers.ts`: isRoutinesRefusal, answered
- Tests: routine-office-actions.test.ts

## adapters/office-tools/

- `finding-office-tools.ts`: FindingOfficeTools
- `routine-office-tools.ts`: LIST_ROUTINES, READ_ROUTINE, RoutineOfficeTools

## adapters/pipelines/

- `pipeline-routines-registration.ts`: PipelineRoutinesRegistration
- `pipelines-routine-pipelines.ts`: PipelinesRoutinePipelines

## adapters/postgres/

- `postgres-routine-finding-repository.ts`: PostgresRoutineFindingRepository
- `postgres-routine-repository.ts`: PostgresRoutineRepository
- `postgres-routine-run-repository.ts`: PostgresRoutineRunRepository
- `routines.schema.ts`: routines, routineRuns, routineFindings

## adapters/projects/

- `project-routines-registration.ts`: ProjectRoutinesRegistration
- `projects-routine-projects.ts`: ProjectsRoutineProjects

## adapters/websocket/

- `routine-web-events.ts`: RoutineWebEvents

## adapters/work/

- `work-routine-finding-tasks.ts`: WorkRoutineFindingTasks
- `work-routine-run-tasks.ts`: WorkRoutineRunTasks

## application/

- `routine-briefs.ts`: RunBrief, LastFinishedRun, RoutineBriefs
- `routine-clock.ts`: RoutineClock
- `routine-findings.ts`: FindingAsked, FindingOrigin, RoutineFindings
- `routine-locks.ts`: RoutineLocks
- `routine-run-reader.ts`: LatestRuns, RoutineRunReader
- `routine-runs.ts`: RoutineRunList, RoutineRuns
- `routines.ts`: NewRoutineFields, RoutineChangeAsker, RoutineRead, Routines
- Tests: routine-findings.test.ts, routine-runs.test.ts, routines.test.ts

## domain/

- `office-clock.ts`: Weekday, TimeOfDay, isTimeOfDay, weekdayOf, atTimeOfDay
- `routine-events.ts`: RoutineChanged, RoutineCouldNotStart
- `routine-finding.ts`: FindingHow, MOST_OPENED_BY_A_RUN, RoutineFinding, FindingTask, RunFinding, findingKeyOf, openedATask, howFound
- `routine-not-found.ts`: RoutineNotFound
- `routine-problems.ts`: RoutineProblem, DailyMeasure, RoutineEngine, RoutinePipeline, RoutineStaffing, RoutineProject, RoutineSurroundings, whyNotSwitchedOn, whyItCannotRun
- `routine-refused.ts`: RoutineRefused
- `routine-run.ts`: RunNowBy, RoutineRun, RoutineRunStart, RunTaskStatus, RunTaskStanding, RoutineRunRead, quietResultOf, endedDone, taskIdOf, madeTaskIdOf, PassedDueTimes, passedDueTimes
- `routine.ts`: RoutineTaskKind, RoutinePriority, RoutinePublishing, UsageCap, RoutineFields, RoutineUser, Confirmation, Routine, NEW_ROUTINE_FIELDS, newRoutine, changedRoutine, confirmedRoutine, switchedOn, switchedOff, switchOnProblems, fieldsOf
- `schedule.ts`: DaysOfTheWeek, DayOfTheMonth, Schedule, EVERY_WEEKS, EVERY_MONTHS, scheduleProblems, nextDueTimes, TimeOfDay, Weekday
- Tests: routine.test.ts, schedule.test.ts

## ports/

- `routine-finding-repository.ts`: RoutineFindingRepository
- `routine-finding-tasks.ts`: FindingToOpen, RoutineFindingTasks
- `routine-pipelines.ts`: StaffedPipeline, RoutinePipelines
- `routine-projects.ts`: RoutineProjects
- `routine-repository.ts`: RoutineChangeRecord, RoutineRepository
- `routine-run-repository.ts`: RoutineRunRepository
- `routine-run-tasks.ts`: RoutineRunToOpen, RoutineRunOpened, RoutineRunTasks
