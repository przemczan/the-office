# Experiments: module map

## Owns

- What an Experiment's set-up holds and its rules (`domain/experiment.ts`, `domain/experiment-problems.ts`): what a save is refused for, each reason at its field, and what a start would be refused for, read live.
- The paths and patterns of the files that may change (`domain/file-patterns.ts`).
- The Experiments (`application/experiments.ts`, table `experiments`): setting one up, changing it while it is a Draft, and copying it.
- Starting, stopping and removing one (`application/running-experiments.ts`): one start is scored at a time, Office-wide, in the order they started, held by the fire alarm and taken up again after a restart. `application/experiment-moves.ts` holds, ends and announces it.
- Whose turn it is (`application/experiment-turns.ts`): weighed live, first the room (`ports/experiment-room.ts`), then the usage cap (`usage-holds.ts`), with what holds the others recorded (`domain/experiment-hold.ts`). `RunningExperiments` makes the one going on give way, and lets one past its cap once.
- Scoring a version of the code (`application/scorer.ts`, its steps and judgement `domain/scoring.ts`, reading a number `domain/score.ts`): the one part for the start, the tries, the best beside them and the final check; each caller gives its plan, its place and its log. The start's runs are the table `experiment_scores`.
- The tries (`application/tries.ts`, table `experiment_tries`): between two it ends, holds or begins the next; the Agent's part is `try-making.ts` with its session `try-session.ts` and its texts `try-briefs.ts`, the scoring and the verdict `try-scoring.ts`, and what a user or an Agent reads of them `try-reads.ts`.
- A Task from a try (`application/try-tasks.ts`, `domain/try-task.ts`): what the window fills in, and making it, its change kept for its branch first.
- How a try is compared, judged and what ends the Experiment: `domain/try-comparison.ts`, `try-judgement.ts`, `tries-end.ts`.
- What may change (`domain/what-may-change.ts`, `application/changeable-files.ts`): held as the Agent writes and again before scoring.
- The final checks (`application/final-checks.ts`, table `experiment_final_checks`), the users' alone, and hiding their data folders, and `<office-data>/final-checks/`, from every session (`application/final-check-folders.ts`).
- Running them (`application/running-final-checks.ts`, `domain/final-check-run.ts`): on the start, on the start again and the last kept tries, and again on an ended Experiment when a user asks, each version in a checkout of its own.
- What a run printed, and removing it 30 days after the Experiment ended (`application/run-outputs.ts`, `domain/output-kept.ts`), the final check's included.
- What came out of an Experiment, told once as `ExperimentCameOut`: never after Stop now, never how its final check went.
- Its Office actions and the reading tools `list_experiments` and `read_experiment`; the tries' session alone has `finish_try` and `end_tries`; the final check has routes alone, as it is the users'.

## Talks to

- Projects: a Project's commands, every Project's folder, the base branch's files as last fetched; `ExperimentWorktrees`, for an Experiment's worktree and the commands run in it, in its run environment when the Project's is On; `FinalCheckCheckouts`, for a final check's own checkouts; `SessionPeople`, for who an Agent's call is by.
- People: who holds Implements, a Role's person and whether they edit files, and their engine in the Project.
- Run environments: `ExperimentsGoingOn`, which it tells whose run environments its sweep keeps; `RunEnvironmentRoom`, whether one is free and who takes it.
- Work: `EngineUses`, the engine's caps and use now, as a Routine's cap is measured; `OwnCapHolds`, what its cap and the engine's hold it for; `FreeDesks`, whether a desk is free, and `TaskService`, for the title of the Task it gave way to, and to make, find and unlink the Tasks from its tries (`ports/experiment-tasks.ts`); `FireAlarmService` and its events. Work never calls Experiments.
- Engine: `RefusedFolders`, which it fills at start with the final checks' data folders.
- Conversations: `WorkRecords.provideOwnWork`, for whose own work an Experiment is; `StageThreads.openForExperiment` and `SessionThreads`, for the Thread its tries are made in and whose session calls a tool.
- Prompt templates: the texts the Agent of the tries is told, the domain Experiments.

## Traps

- Nothing an Agent reads may hold any of a final check but that there is one: no Office tool's answer, `cannotStart`, event, refusal of an Office action, log line or error. Its queries go through `withoutItsValues`, as Drizzle's error lists a query's values.
- A data folder is hidden before it is saved, and The Office doesn't start when the folders can't be read. A final check's problems are only in its own routes' answers.
- `RunningFinalChecks` never throws or logs why a final check failed; a failed start's record says only that it didn't run through. Its runs are in `experiment_final_checks` alone.
- A final check's run holds a run environment by its own id, so the room is asked with `runEnvironmentOf`; by the Experiment's id it would give way to itself.
- `endReason` set with no `endedAt` means the tries have ended and the final check is left, Running or Held; no usage cap holds it then.
- Locks: `NEXT_EXPERIMENT` before an Experiment's own. The scoring records its end without the Experiment's lock, as whoever stops it holds that lock while waiting for it.
- Changes of room or use are ignored until `takeUp()` has run. Every hold frees the run environment and keeps the worktree.
- A used-up window recorded as a hold stands until its reset time, even when it frees sooner, as a refused turn would loop.
- `gaveWay` counts only being stopped while going on; one that never ran is Held for room without counting.
- A start refused for its final check says only that it can't run as set up. A failed start keeps its runs until the next start; Stop drops them.
- A try's version is recorded and saved before it is scored, and its result before the best moves, so a restart repeats no finished try. A session ends with each try; the next resumes it, or starts fresh in the same Thread.
- `heldBy` can be null on a Held Experiment for a moment, before the next start is chosen.
- A change is refused only for the fields it changes, so a command gone from the Project since doesn't block the rest; it shows in `cannotStart`.
- A copy an Agent asked for, by Proposal too, leaves the final check out, and its answer mustn't tell whether there was one to leave.

## Spec

- [2.21 Experiments](../../../../../docs/spec/2.21-experiments.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

ExperimentsModule, ExperimentsModuleOptions, ExperimentCameOut, RunOutputs, RunningExperiments

## Domain events

- `domain/experiment-events.ts`: ExperimentCameOut, ExperimentChanged

## HTTP routes (under `/api`)

- `GET /experiments`: ExperimentsController.list
- `GET /experiments/:id`: ExperimentsController.one
- `GET /experiments/:id/tries`: ExperimentsController.tries
- `GET /experiments/:id/tries/:number`: ExperimentsController.oneTry
- `GET /experiments/:id/tries/:number/changes`: ExperimentsController.tryChanges
- `GET /experiments/:id/tries/:number/task-draft`: ExperimentsController.tryTaskDraft
- `GET /experiments/:id/runs/:runId/output`: ExperimentsController.runOutput
- `GET /projects/:projectId/experiments/engine`: ExperimentsController.engine
- `GET /projects/:projectId/experiments/matching-files`: ExperimentsController.matchingFiles
- `POST /experiments/:id/past-usage-cap`: ExperimentsController.goOnPastUsageCap
- `GET /experiments/:id/final-check`: ExperimentsController.finalCheck
- `PUT /experiments/:id/final-check`: ExperimentsController.saveFinalCheck
- `DELETE /experiments/:id/final-check`: ExperimentsController.removeFinalCheck
- `POST /experiments/:id/final-check/run`: ExperimentsController.runFinalCheck
- `POST /experiments/:id/final-check/stop`: ExperimentsController.stopFinalCheck
- `GET /experiments/:id/final-check/runs/:runId/output`: ExperimentsController.finalCheckOutput

## Tables

- `adapters/postgres/experiments.schema.ts`: experiments, experiment_tries, experiment_scores, experiment_final_checks

## Files

### ./

- `experiments-app.fixtures.ts`: SECRET_COMMAND, experimentsApp
- `experiments.fixtures.ts`: WINDOWS_ENGINE, UNCAPPED_ENGINE, ExperimentProjectsStandIn, commandsOf, ExperimentCheckoutsStandIn, ExperimentTasksStandIn, FinalCheckCheckoutsStandIn, ExperimentFireAlarmStandIn, ExperimentRoomStandIn, ExperimentUsageCapsStandIn, ExperimentPeopleStandIn, ScriptedTurn, ExperimentAgentsStandIn
- `experiments.module.ts`: ExperimentsModuleOptions, ExperimentsModule
- `index.domain.ts`: ExperimentOutcome

### adapters/

- `experiment-words.ts`: Telling, usageCapWords, budgetWords, checksWords, cannotStartWords, progressWords, experimentLine, experimentRecord, failedOutputWords

### adapters/conversations/

- `own-experiments-registration.ts`: OwnExperimentsRegistration
- `stage-threads-experiment-agents.ts`: StageThreadsExperimentAgents
- Tests: stage-threads-experiment-agents.test.ts

### adapters/http/

- `experiment-office-actions.controller.ts`: ExperimentOfficeActionsController
- `experiment-refusals.filter.ts`: ExperimentRefusalsFilter
- `experiment-responses.ts`: experimentResponse, experimentEngineResponse, finalCheckResponse
- `experiment-start-response.ts`: experimentStartResponse
- `experiment-try-responses.ts`: experimentProgressResponse, experimentTryResponse, experimentTryTaskResponse, experimentTryTaskDraftResponse, experimentTryDetailResponse, experimentTryChangesResponse
- `experiments.controller.ts`: ExperimentsController
- Tests: experiment-try-reads.test.ts, experiment-try-tasks.test.ts

### adapters/office-actions/

- `experiment-office-actions.ts`: ExperimentOfficeActions
- `experiment-tool-answers.ts`: isExperimentsRefusal, answered
- Tests: experiment-office-actions.test.ts

### adapters/office-tools/

- `experiment-office-tools.ts`: ExperimentOfficeTools
- `try-office-tools.ts`: TryOfficeTools

### adapters/people/

- `people-experiment-people.ts`: PeopleExperimentPeople

### adapters/postgres/

- `experiments.schema.ts`: experiments, experimentTries, experimentScores, KeptFinalCheckRun, experimentFinalChecks
- `postgres-experiment-repository.ts`: PostgresExperimentRepository
- `postgres-final-check-repository.ts`: PostgresFinalCheckRepository, ONE_UNFINISHED, FINAL_CHECK_COLUMNS
- `postgres-scoring-run-repository.ts`: PostgresScoringRunRepository
- `postgres-try-repository.ts`: PostgresTryRepository
- `without-its-values.ts`: withoutItsValues
- Tests: postgres-try-repository.test.ts

### adapters/projects/

- `projects-experiment-checkouts.ts`: ProjectsExperimentCheckouts
- `projects-experiment-projects.ts`: ProjectsExperimentProjects
- `projects-final-check-checkouts.ts`: ProjectsFinalCheckCheckouts

### adapters/prompt-templates/

- `experiments-prompt-templates.ts`: ExperimentsPromptTemplates

### adapters/run-environments/

- `experiments-going-on-registration.ts`: ExperimentsGoingOnRegistration

### adapters/websocket/

- `experiment-web-events.ts`: ExperimentWebEvents

### adapters/work/

- `work-experiment-fire-alarm.ts`: WorkExperimentFireAlarm
- `work-experiment-room.ts`: WorkExperimentRoom
- `work-experiment-tasks.ts`: WorkExperimentTasks
- `work-experiment-usage-caps.ts`: WorkExperimentUsageCaps
- Tests: work-experiment-room.test.ts

### adapters/workstation/

- `node-workstation-folders.ts`: NodeWorkstationFolders

### application/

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

### domain/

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

### ports/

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
