# Files of `apps/service/src/modules/experiments`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `experiments-app.fixtures.ts`: SECRET_COMMAND, experimentsApp
- `experiments.fixtures.ts`: WINDOWS_ENGINE, UNCAPPED_ENGINE, ExperimentProjectsStandIn, commandsOf, ExperimentCheckoutsStandIn, ExperimentTasksStandIn, FinalCheckCheckoutsStandIn, ExperimentFireAlarmStandIn, ExperimentRoomStandIn, ExperimentUsageCapsStandIn, ExperimentPeopleStandIn, ScriptedTurn, ExperimentAgentsStandIn
- `experiments.module.ts`: ExperimentsModuleOptions, ExperimentsModule
- `index.domain.ts`: ExperimentOutcome

## adapters/

- `experiment-words.ts`: Telling, usageCapWords, budgetWords, checksWords, cannotStartWords, progressWords, experimentLine, experimentRecord, failedOutputWords

## adapters/conversations/

- `own-experiments-registration.ts`: OwnExperimentsRegistration
- `stage-threads-experiment-agents.ts`: StageThreadsExperimentAgents
- Tests: stage-threads-experiment-agents.test.ts

## adapters/http/

- `experiment-office-actions.controller.ts`: ExperimentOfficeActionsController
- `experiment-refusals.filter.ts`: ExperimentRefusalsFilter
- `experiment-responses.ts`: experimentResponse, experimentEngineResponse, finalCheckResponse
- `experiment-start-response.ts`: experimentStartResponse
- `experiment-try-responses.ts`: experimentProgressResponse, experimentTryResponse, experimentTryTaskResponse, experimentTryTaskDraftResponse, experimentTryDetailResponse, experimentTryChangesResponse
- `experiments.controller.ts`: ExperimentsController
- Tests: experiment-try-reads.test.ts, experiment-try-tasks.test.ts

## adapters/office-actions/

- `experiment-office-actions.ts`: ExperimentOfficeActions
- `experiment-tool-answers.ts`: isExperimentsRefusal, answered
- Tests: experiment-office-actions.test.ts

## adapters/office-tools/

- `experiment-office-tools.ts`: ExperimentOfficeTools
- `try-office-tools.ts`: TryOfficeTools

## adapters/people/

- `people-experiment-people.ts`: PeopleExperimentPeople

## adapters/postgres/

- `experiments.schema.ts`: experiments, experimentTries, experimentScores, KeptFinalCheckRun, experimentFinalChecks
- `postgres-experiment-repository.ts`: PostgresExperimentRepository
- `postgres-final-check-repository.ts`: PostgresFinalCheckRepository, ONE_UNFINISHED, FINAL_CHECK_COLUMNS
- `postgres-scoring-run-repository.ts`: PostgresScoringRunRepository
- `postgres-try-repository.ts`: PostgresTryRepository
- `without-its-values.ts`: withoutItsValues
- Tests: postgres-try-repository.test.ts

## adapters/projects/

- `projects-experiment-checkouts.ts`: ProjectsExperimentCheckouts
- `projects-experiment-projects.ts`: ProjectsExperimentProjects
- `projects-final-check-checkouts.ts`: ProjectsFinalCheckCheckouts

## adapters/prompt-templates/

- `experiments-prompt-templates.ts`: ExperimentsPromptTemplates

## adapters/run-environments/

- `experiments-going-on-registration.ts`: ExperimentsGoingOnRegistration

## adapters/websocket/

- `experiment-web-events.ts`: ExperimentWebEvents

## adapters/work/

- `work-experiment-fire-alarm.ts`: WorkExperimentFireAlarm
- `work-experiment-room.ts`: WorkExperimentRoom
- `work-experiment-tasks.ts`: WorkExperimentTasks
- `work-experiment-usage-caps.ts`: WorkExperimentUsageCaps
- Tests: work-experiment-room.test.ts

## adapters/workstation/

- `node-workstation-folders.ts`: NodeWorkstationFolders

## application/

- `changeable-files.ts`: ChangeableFiles
- `experiment-locks.ts`: ExperimentLocks
- `experiment-moves.ts`: Stopped, WAITS_ITS_TURN, ExperimentMoves
- `experiment-turns.ts`: Turn, ExperimentTurns
- `experiments.ts`: ExperimentRead, Experiments
- `final-check-folders.ts`: FinalCheckFolders
- `final-checks.ts`: FinalCheckRead, FinalChecks
- `run-outputs.ts`: OUTPUT_SWEEP, RunOutput, RunOutputs
- `running-experiments.ts`: StopWay, RunningExperiments
- `running-final-checks.ts`: RunningFinalChecks
- `scorer.ts`: ScoringLog, ScoringEnd, ScoringPart, Scorer, keptOutput
- `start-scoring.ts`: StartScoring
- `tries.ts`: Tries
- `try-briefs.ts`: TryTexts, TryBriefs
- `try-making.ts`: StopSignals, ChangeWords, TryMaking
- `try-reads.ts`: TryRead, TryReads
- `try-scoring.ts`: TryingExperiment, TryScoring
- `try-session.ts`: TrySession
- `try-tasks.ts`: TryTaskDraft, TryTasks
- `usage-holds.ts`: UsageHolds
- Tests: final-check-folders.test.ts, running-final-checks.test.ts, scorer.test.ts, tries.test.ts

## domain/

- `experiment-events.ts`: ExperimentOutcome, ExperimentCameOut, ExperimentChanged
- `experiment-hold.ts`: HeldFor, Hold, NO_HOLD, holdsNow, standsUntilOver, sameHold, firstHoldOver
- `experiment-not-found.ts`: ExperimentNotFound
- `experiment-problems.ts`: ExperimentProblem, DailyMeasure, ExperimentEngine, ExperimentProject, ExperimentStaffing, ExperimentSurroundings, saveProblems, startProblems
- `experiment-prompt-templates.ts`: TRIES_INSTRUCTIONS, TRIES_BRIEF, NEXT_TRY, GO_ON_WITH_TRY, TRY_NEEDS_TOOL, TRIES_BUDGET_SPENT, TRIES_HARD_LIMIT, EXPERIMENT_PROMPT_TEMPLATES
- `experiment-refused.ts`: ExperimentRefused, refuseProblems
- `experiment-start.ts`: ExperimentStart, StartFailure, ScoringRun, ScoringRunEnd, StartedExperiment, startingPlan, startedAmong, goingOnInOrder, holderOf
- `experiment-try.ts`: TryState, Try, FinishedTry, TryRun, TriesProgress, NO_PROGRESS, triesHaveEnded, begunTry, finishedAmong, runningAmong, bestAmong
- `experiment.ts`: BetterScore, ExperimentCheck, ExperimentSetup, ExperimentState, SetUpBy, Experiment, refuseUnlessDraft, changedExperiment, setupOf, writtenSetup, changedFields
- `file-patterns.ts`: pathProblem, matchesPattern, startsWithin
- `final-check-run.ts`: FinalCheckRun, FinalCheckFailure, FinalCheckRecord, NO_FINAL_CHECK_RUN, finalCheckPlan, runToCome, finallyChecked, holdsUp, whyNotRunAgain
- `final-check.ts`: FinalCheck, DataFolder, DataFolderSurroundings, writtenFinalCheck, finalCheckProblems
- `output-kept.ts`: outputsKeptSince, isOutputRemoved
- `score.ts`: Score, readScore, scoreWords, medianOf
- `scoring.ts`: PlannedCommand, ScoringPlan, ScoringStep, Reading, StepEnd, ScoringPlace, StepFailure, Measured, LEAST_RUNS_AT_THE_START, stepsOf, scoreStepsOf, checkStepsOf, planOfATry, judgedStep, measured, checkResult
- `tries-end.ts`: TryResult, ExperimentResult, nothingBetterInARow, whyNoMoreTries, bestIsToBeProvenAgain, needsAFreshLook, resultOf
- `try-comparison.ts`: improvementNeeded, isImproved, standingScore, gotWorse
- `try-judgement.ts`: TryCheck, HeldAgainst, ScoreJudgement, judgedScore, judgedChecks
- `try-not-found.ts`: TryNotFound
- `try-task.ts`: TaskStateOfTry, TaskOfTry, TaskWords, taskOfTry, TryToTake, tryToTake, refuseSecondTask, keptBefore, taskWords
- `try-tool-names.ts`: FINISH_TRY_TOOL, END_TRIES_TOOL
- `what-may-change.ts`: NamedByCommands, WhatMayChange, mayChange, lockedWords, whyAllLocked, namedByCommands
- Tests: experiment-start.test.ts, file-patterns.test.ts, final-check-run.test.ts, final-check.test.ts, output-kept.test.ts, score.test.ts, scoring.test.ts, tries-end.test.ts, try-comparison.test.ts, try-judgement.test.ts, what-may-change.test.ts

## ports/

- `experiment-agents.ts`: AgentRequest, AgentTurn, AgentAtWork, ExperimentAgents
- `experiment-checkouts.ts`: VersionChanges, VersionSinceStart, FitOnBase, ExperimentCheckouts
- `experiment-fire-alarm.ts`: ExperimentFireAlarm
- `experiment-people.ts`: ChosenStaff, StaffingReader, ExperimentPeople
- `experiment-projects.ts`: ExperimentProjects
- `experiment-repository.ts`: KeptExperiment, ExperimentRepository
- `experiment-room.ts`: ExperimentRoom
- `experiment-tasks.ts`: TaskToMake, ExperimentTasks
- `experiment-usage-caps.ts`: UsageHold, UsageWeighing, ExperimentUsageCaps
- `final-check-checkouts.ts`: FinalCheckVersion, FinalCheckCheckouts
- `final-check-repository.ts`: FinalCheckRepository
- `scoring-run-repository.ts`: RunOfTry, ScoringRunRepository
- `try-repository.ts`: TryRepository
- `workstation-folders.ts`: WorkstationFolders
