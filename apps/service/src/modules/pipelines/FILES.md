# Files of `apps/service/src/modules/pipelines`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `agent-stage-runner.fixtures.ts`: implement, corrected, WINDOW_RESET, aRefusedTurn, A_REFUSED_SESSION, refusedCorrection
- `index.fixtures.ts`: ownProjectsStartedTasks, projectPipelinesForTests
- `pipeline-library.module.ts`: PipelineLibraryModule
- `pipelines-application.fixtures.ts`: PipelinesApplication, startPipelinesApplication, startPipelinesApplicationOn, startPipelinesApplicationWith, PipelinesEngine, walkStages, runsOf, anAgentStage, aTurn, anAgentSession, AN_INTERRUPTED_SESSION, aDoneResult, A_WAITING_RESULT, anAskedDecision, asksOnce, answerAsked, answerLastDecision
- `pipelines.module.ts`: PipelinesModuleOptions, PipelinesModule
- `project-pipelines.fixtures.ts`: projectPipelinesForTests
- `publish-stage.fixtures.ts`: implement, publish, reviewedPublish, PULL_REQUEST, branchOnlyPublish
- `stage-interpreter-alarm.fixtures.ts`: implement, review, HELD, open, start, scheduleOf, soundTheAlarm, whileTheFirstTurnRuns, resume, statusesOf
- `stage-interpreter-decisions.fixtures.ts`: scriptStage, draft, agentDone, A_WAITING, pipelines, aStageThread, startWith, failing, statusesOf, onWaiting, answerFirstOption, statesOf, ARCHITECT, hireTheArchitect, failuresPutTo
- `stage-interpreter-restart.fixtures.ts`: implement, review, tests, RESTART_QUESTION, RESTARTED, open, start, close, startUp, aRunLeftRunning, outcomesOf
- `stage-interpreter-stop.fixtures.ts`: implement, review
- `usage-history.module.ts`: UsageHistoryModule

## adapters/conversations/

- `pipeline-proposals.ts`: PipelineProposals
- `project-pipeline-proposals.fixtures.ts`: aNewOne, aChangeTo, fieldsOf
- Tests: project-pipeline-proposals.full.test.ts, project-pipeline-proposals.test.ts

## adapters/http/

- `gate-refusals.filter.ts`: GateRefusalsFilter
- `given-stages.ts`: withStagesGiven, givenStage
- `pipeline-library-refusals.filter.ts`: PipelineLibraryRefusalsFilter
- `pipeline-library.controller.fixtures.ts`: anEdit
- `pipeline-library.controller.ts`: PipelineLibraryController
- `pipeline-responses.ts`: toPipelineResponse, toPipelineUseResponse, toProjectPipelineResponse, toStageTemplateResponse, toLinkedStageResponse, toStageProblemResponse, toTaskStagesResponse
- `pipelines-office-actions.controller.ts`: PipelinesOfficeActionsController
- `pipelines.controller.ts`: PipelinesController
- `project-pipeline-library.controller.fixtures.ts`: LINUX_CHECK, aNewProjectPipeline, projectPipelineRequests
- `project-pipeline-library.controller.ts`: ProjectPipelineLibraryController
- `project-pipelines.controller.ts`: ProjectPipelinesController
- `prompt-template-office-actions.controller.ts`: PromptTemplateOfficeActionsController
- `prompt-template-refusals.filter.ts`: PromptTemplateActionRefusalsFilter
- `restart-refusals.filter.ts`: RestartRefusalsFilter
- `stage-template-library.controller.ts`: StageTemplateLibraryController
- `stage-templates.controller.fixtures.ts`: aStage, refusal
- `stage-templates.controller.ts`: StageTemplatesController
- `stages-edit-refusals.filter.ts`: StagesEditRefusalsFilter
- `stand-in-choices.controller.ts`: StandInChoicesController
- `task-engine-cascade.controller.ts`: TaskEngineCascadeController
- `task-stages.controller.fixtures.ts`: tests
- `task-stages.controller.ts`: TaskStagesController
- `task-timeline-responses.ts`: toTaskTimelineResponse
- Tests: pipeline-library.controller.full.test.ts, pipeline-library.controller.test.ts, pipelines.controller.test.ts, project-pipeline-library.controller.full.test.ts, project-pipeline-library.controller.test.ts, stage-templates.controller.full.test.ts, stage-templates.controller.test.ts, task-engine-cascade.controller.test.ts, task-restart.controller.test.ts, task-stages.controller.full.test.ts, task-stages.controller.test.ts, task-timeline.controller.test.ts

## adapters/office-actions/

- `answered.ts`: Answered, answered
- `library-office-actions.ts`: LibraryOfficeActions
- `pipelines-office-actions.ts`: PipelinesOfficeActions
- `prompt-template-office-actions.ts`: PromptTemplateOfficeActions, promptTemplateBody
- Tests: gate-office-actions.test.ts, library-office-actions.test.ts, pipelines-office-actions.test.ts, prompt-template-office-actions.test.ts

## adapters/office-tools/

- `pipeline-office-tools.ts`: PipelineOfficeTools
- Tests: pipeline-proposal-tools.test.ts, stage-history-office-tool.full.test.ts

## adapters/postgres/

- `pipelines.schema.ts`: pipelines
- `postgres-pipeline-repository.ts`: PostgresPipelineRepository
- `postgres-project-pipeline-repository.ts`: PostgresProjectPipelineRepository
- `postgres-staffing-hold-repository.ts`: PostgresStaffingHoldRepository
- `postgres-stage-run-repository.ts`: PostgresStageRunRepository
- `postgres-stage-template-repository.ts`: PostgresStageTemplateRepository
- `postgres-task-stages-repository.ts`: PostgresTaskStagesRepository
- `project-pipelines.schema.ts`: projectPipelines
- `staffing-holds.schema.ts`: staffingHolds
- `stage-runs.schema.ts`: stageRuns
- `stage-templates.schema.ts`: stageTemplates
- `task-stages.schema.ts`: taskStages
- Tests: built-in-setup-briefs-migration.test.ts, onboard-actions-brief-migration.test.ts, pipeline-flows-migration.test.ts, postgres-project-pipeline-repository.test.ts, postgres-stage-run-repository.test.ts, postgres-stages-as-flows.test.ts, project-pipelines-legacy-migration.test.ts, project-setting-briefs-migration.test.ts, project-setting-proposal-tools-retired-migration.test.ts, publish-a-branch-migration.test.ts, resolve-template-migration.test.ts, set-up-brief-migration.test.ts, stage-budgets-migration.test.ts, stage-duties-migration.test.ts, stage-positions-migration.test.ts

## adapters/prompt-templates/

- `pipelines-prompt-templates.ts`: PipelinesPromptTemplates
- Tests: pipelines-prompt-templates.test.ts

## adapters/websocket/

- `pipelines-web-events.ts`: PipelinesWebEvents
- Tests: pipelines-web-events.full.test.ts

## application/

- `agent-stage-runner.ts`: AGENT_STAGE_OFFICE_TOOLS, ROUTINE_STAGE_OFFICE_TOOLS, AgentStageRunner
- `alarm-resumes.ts`: AlarmResumes
- `auto-mode-gates.ts`: AutoModeGates, OpenedGate
- `command-set-up-by.ts`: setUpByOf
- `condition-commands.ts`: WeighCommandMove, ConditionCommands
- `ended-task-worktrees.ts`: EndedTaskWorktrees
- `gate-service.ts`: GateService
- `gate-stage-runner.ts`: GateStageRunner
- `initiative-branch-stages.ts`: InitiativeBranchStages
- `linked-stages.ts`: LinkedStage, LinkedStageRef, RefusedPipeline, TemplateEditApplied, LinkedStages
- `open-gate-decisions.ts`: OpenGateDecisions
- `pipeline-library-editor.ts`: PipelineCheck, PipelineLibraryEditor
- `pipeline-library.ts`: PipelineCommands, ReadStage, ReadPipeline, PipelineForTask, PipelineLibrary
- `pipeline-routines.ts`: PipelineRoutine, PipelineRoutineLister, PipelineRoutines
- `publish-stage.ts`: PublishStage
- `resolve-stage-git.ts`: ResolveBegun, ResolveStageGit
- `role-fillings.ts`: RoleFillings
- `roles-named-in-stages.ts`: RolesNamedInStages
- `running-stage-runs.ts`: RunningStageRuns
- `script-stage-runner.fixtures.ts`: aScriptStage, tests, passing, failing
- `script-stage-runner.ts`: ScriptStageRunner
- `staffing-holds.ts`: StaffingHolds
- `stage-branch-update.ts`: StageBranchUpdateAnswer, StageBranchUpdate
- `stage-command-runs.ts`: StageCommandRuns
- `stage-git.ts`: StageStart, StageGit
- `stage-history.ts`: StageHistory
- `stage-interpreter.ts`: StageInterpreter
- `stage-project-commands.ts`: StageProjectCommands
- `stage-result-words.ts`: HandoverNoteWords, TaskStageRunsOutline, StageResultWords
- `stage-route-choices.ts`: CHOOSE_ROUTE_TOOL, StageRouteChoiceAnswer, AskedRouteChoice, StageRouteChoices
- `stage-run-engines.ts`: StageRunEngines
- `stage-run-environment-definitions.ts`: StageRunEnvironmentDefinitions
- `stage-run-interruption.ts`: StageRunInterruption
- `stage-run-logs.ts`: StageRunLogs
- `stage-run-totals.ts`: StageRunTotals
- `stage-run-waits.ts`: StageRunWaits
- `stage-runner.ts`: StageOfKind, StageWork, StageRunner
- `stage-runners.ts`: StageRunners
- `stage-runs-files.ts`: StageRunsFiles
- `stage-runs-running-now.ts`: StageRunsRunningNow
- `stage-template-library-editor.ts`: StageTemplateLibraryEditor
- `stage-template-library.ts`: StageTemplateLibrary
- `stand-in-choices.ts`: STAGE_STAND_IN_NEEDS, HeldForStandInChoice, WaitingStandInChoice, StandInChoices, heldForChoice
- `stand-in-switches.ts`: StandInSwitchOutcome, StandInSwitchResult, StandInSwitches
- `task-gate-runs.ts`: TaskGateRuns
- `task-park-refusals.ts`: PUBLISH_RUNNING_AGAINST_PARK, TaskParkRefusals
- `task-restarts.ts`: RestartChoice, TaskRestarts
- `task-role-engines.ts`: StageOwnEffort, TaskRoleWork, TaskRoleEngine, TaskEngines, TaskRoleEngines
- `task-stages-service.fixtures.ts`: builtIn, quickFix, withGate, taskCopyOf, refusalOf
- `task-stages-service.ts`: TaskStagesService, namedRoles
- `task-start-over-work.ts`: TaskStartOverWork
- `task-timelines.ts`: TaskTimelines
- `unfinished-stage-runs.ts`: UnfinishedStageRun, UnfinishedStageRuns
- `usage-history.ts`: UsageHistory
- `waits-before-publishing.ts`: WaitsBeforePublishing
- Tests: agent-stage-runner-stand-ins.test.ts, agent-stage-runner-usage-window.test.ts, agent-stage-runner.full.test.ts, agent-stage-runner.test.ts, conflict-resolution-stages.full.test.ts, duty-stages.full.test.ts, ended-task-worktrees.test.ts, gate-publish-test-project-check.test.ts, linked-stages.full.test.ts, parallel-work-test-project-check.test.ts, pipeline-library.test.ts, publish-a-branch-stages.test.ts, publish-stage-lines.test.ts, publish-stage.full.test.ts, publish-stage.test.ts, publishing-task-stages.test.ts, resolve-stage-git.test.ts, roles-named-in-stages.full.test.ts, running-task-test-project-check.test.ts, script-stage-runner.full.test.ts, script-stage-runner.test.ts, set-up-test-targets-stages.full.test.ts, staffing-holds.full.test.ts, stage-branch-update.full.test.ts, stage-editor-test-project-check.test.ts, stage-interpreter-alarm.full.test.ts, stage-interpreter-alarm.test.ts, stage-interpreter-auto-mode-gates.test.ts, stage-interpreter-decisions.full.test.ts, stage-interpreter-decisions.test.ts, stage-interpreter-edited.full.test.ts, stage-interpreter-flows.full.test.ts, stage-interpreter-gates.test.ts, stage-interpreter-restart.full.test.ts, stage-interpreter-restart.test.ts, stage-interpreter-routine-cap.test.ts, stage-interpreter-stop.full.test.ts, stage-interpreter-stop.test.ts, stage-interpreter-telemetry.full.test.ts, stage-interpreter-test-project-check.test.ts, stage-interpreter.test.ts, stage-project-commands.full.test.ts, stage-project-commands.test.ts, stage-result-words.full.test.ts, stage-route-choices.test.ts, stage-run-environment-definitions.test.ts, stage-run-interruption.full.test.ts, stage-run-interruption.test.ts, stage-run-logs.test.ts, stage-runs-files.test.ts, stage-runs-running-now.test.ts, stage-template-library.test.ts, stand-in-choices.test.ts, stand-in-switches.test.ts, task-restarts.test.ts, task-role-engines.full.test.ts, task-stages-service.full.test.ts, task-stages-service.test.ts, unfinished-stage-runs.test.ts, usage-estimates-test-project-check.test.ts, usage-history.full.test.ts, waits-before-publishing.test.ts

## domain/

- `agent-command.ts`: AgentCommand, agentCommandOf, AgentCommandEnd, agentCommandAnswer
- `agent-stage-brief-templates.ts`: EARLIER_STAGE_RESULT, STAGE_BRIEF, STAGE_HELD, STAGE_RUNS_AGAIN, STAGE_SENT_AGAIN, STAGE_MESSAGE, STAGE_HANDOVER, STAGE_ROUTES_OUT, STAGE_RESTARTED, AGENT_STAGE_BRIEF_TEMPLATES
- `agent-stage-brief.ts`: AGENT_STAGE_INSTRUCTIONS, AGENT_STAGE_THREAD_INSTRUCTIONS, BriefCommitMessage, RecheckedCommitMessage, BriefTask, EarlierResult, AgentStageRecord, agentStageRecord, AnsweredQuestion, CarriedRound, StageWorkReasons, StagePipeline, HeldRun, agentStageWork, restartedSessionWork, isLastAgentStageBeforePublish, workSentAgain, stageResultWords, earlierResults
- `alarm-resume.ts`: ResumeKind, TaskResume, WalkAhead, SessionAhead, walkAhead, taskResumeOf
- `allowed-commands.ts`: RunPermission, CommandPermission, NamedCommand, AllowedCommands, stageProjectCommands, BRIEF_COMMANDS, allowedCommands, commandKeyRefusal
- `base-words.ts`: TaskBases, baseWords, publishLandingWords, publishingModeWords
- `built-in-pipelines-before-flows.fixtures.ts`: builtInPipelinesBeforeFlows
- `built-in-pipelines.ts`: ONBOARD_PIPELINE, SET_UP_RUN_ENVIRONMENT_PIPELINE, SET_UP_TEST_TARGETS_PIPELINE, PUBLISH_A_BRANCH_PIPELINE, RESOLVE_CONFLICTS_PIPELINE, builtInPipelines
- `built-in-stage-templates.ts`: resolveStageTemplate, reviewTheDiffStageTemplate, builtInStageTemplates
- `condition-command-results.ts`: recordedCommandResults
- `conditions.ts`: Weight, CommandTest, CommandResults, Weighing, RouteChoice, GroupWeight, weighRoutes, weighGroup
- `conflict-handling.ts`: takesPublishResult, isConflictRoute, conflictOnlyStages
- `definition-of-done-reports.ts`: StatementStanding, StandingStatement, reportedMet, reportedOutOfReach, definitionOfDoneStandings, definitionOfDoneStandingsIn, standingAs, LeftToCheckReason, LeftToCheck, leftToCheck
- `flow.ts`: FlowStage, GridStage, straightLineFlow, asFlow, GivenStage, withGivenLimits, isRouteBack, namedFlow, withPlacesForThePreviousRelease, withoutLayout, withProposedPositions, proposedEndPosition, isStraightLine, reachableFrom
- `followed-hard-switches.ts`: FollowedHardSwitchValue, FollowedHardSwitches, HARD_SWITCHES, hardSwitchesSection
- `gate-decision.ts`: GateDecisionRecord, autoModeGateDecision, lastAgentStageBefore
- `gate-refused.ts`: GateRefused
- `gate.ts`: GATE_REACHED, waitingGateRun, lastActedOnGateRun, sendBackTargets, agentStageFollowsGate, gateActionProblems, gateEvent, GateAnswerer, gateActionOfAnswer
- `library-pipeline.ts`: PipelineEdit, TaskOnPipeline, ProjectOnPipeline, InitiativeOnPipeline, PipelineUse, pipelineEditProblems, pipelineEditFlags, proposedStagesProblems, proposedEdit, addedPipeline, savedPipeline, copiedPipeline, pipelineUse, publishStageProblems, missingCommandProblems, removalProblems
- `merge-base-first.ts`: RESOLVE_BRIEF, MERGE_BASE_CLEAN, RESOLVE_AFTER_TEST, RESOLVE_AFTER_GATE, MERGE_BASE_FIRST_TEMPLATES, resolveBrief, resolvedByTheUser, broughtBackBy
- `pipeline-library-events.ts`: PipelineAdded, PipelineSaved, PipelineRemoved
- `pipeline-library-refusals.ts`: PipelineRemovalRefused, UnknownPipeline, UnknownProjectPipeline, UnknownStageTemplate
- `pipeline-names.ts`: TakenName, pipelineNameProblems, comparableName
- `pipeline-walk.ts`: RouteCount, FollowedRoute, RouteAtLimit, WalkQuestion, NextMove, RESTARTS_ASKED_AT, nextMove, routesFollowed, routeCounts, passingUnasked, statementList, gateChecksDefinitionOfDone
- `pipeline.ts`: Pipeline, StageProblemAt, StageProblemLevel, StageProblem, pipelineProblem, asWarnings, stageProblems, stageWarnings, problemOnStage, singleStageProblems
- `pipelines-prompt-templates.ts`: PIPELINES_PROMPT_TEMPLATES
- `positions.ts`: CARD_WIDTH, STAGE_GAP, COLUMN_PITCH, ROW_GAP, GRID_STEP, estimatedCardHeight, positionsFromPlaces, withFilledPositions
- `project-pipeline.ts`: CopiedFrom, ProjectPipeline, ProjectPipelineEdit, NewProjectPipeline, ProposedProjectPipeline, PipelinesAround, asPipeline, projectPipelineEditProblems, projectPipelineNameProblems, proposedProjectPipelineProblems, copiedProjectPipeline, savedProjectPipeline
- `proposed-routes.ts`: StageRouteChange, KeptStageProblem, ProposedRoutes, routeChangesOf, routesWords
- `publish-result.ts`: PublishResult, PUBLISH_RESULTS, DONE_PUBLISH_RESULTS, publishResultOf, PUBLISH_RESULT_NAMES, isPublishResultTest
- `publish-stages.ts`: KeptPublishStage, RESOLVE_KEY, RESOLVE_TEST_KEY, RESOLVE_GATE_KEY, CONFLICT_ROUTE_LIMIT, RESOLVE_TEST_COMMAND, ENDED_CONFLICT, withPublishStages
- `publish.ts`: CommitMessage, RemoteBranch, ResolveStart, ResolveEnd, BaseTakenIn, Publication, publishedMessage, publishOutcome, shippedWork, publishedVariables, UnfinishedPublication, unfinishedPublication, publishedSummary, afterPublishingFailedOutcome, shippedOutcome, continuedOutcome
- `ready-to-publish-gate.ts`: READY_TO_PUBLISH_KEY, READY_TO_PUBLISH_NAME, isReadyToPublishGate
- `resolve-template.ts`: RESOLVE_TEMPLATE_ID, RESOLVE_TEMPLATE_NAME, RESOLVE_TEMPLATE_BUDGET, RESOLVE_TEMPLATE_BRIEF
- `restart-refused.ts`: RestartRefused
- `route-choices.ts`: END_ROUTE_KEY, ChoiceRow, choiceRowsOf, hasChoiceRows, routeTargetName, NamedChoice, namedChoice, atItsLimit, choiceCountWords
- `route.ts`: Route, RouteLimit, ROUTE_LIMIT_MAX, ROUTE_BACK_LIMIT, GivenRoute, defaultRouteLimit, ENDED_FAILED, ConditionGroup, ConditionTest, StageTestOutcome, StageTest, DefinitionOfDoneTest, CommandTest, ChoiceTest, choiceCondition, agentChoiceOf, choiceRoutesOf, hasChoiceTest, StagePlace, StagePosition, plainRoute, isFailureRoute, isConditionGroup, testsOf, namedRoutes, unnamedRoutes, commandKeysOfRoutes
- `routes-back.ts`: KeptOnFailure, KeptStage, withRoutesBack
- `script-stage-outcome.ts`: scriptStageOutcome, installFailure
- `staffing-decision.ts`: STAFFING_OPTIONS, staffingHoldReason, staffingDecision
- `stage-boundary.ts`: startsAtStageBoundary
- `stage-budget.ts`: ConsultationTokens, stageBudget, stageTokensUsed, budgetReached, budgetOutcome, tokensWords
- `stage-command-run.ts`: CommandOutcome, CommandRun, MovedFiles, ScriptCommandRun, StageCommandPurpose, ConditionCommandTest, StageCommandRun, StageCommandRunWithOutput, Installation, installRuns, failedInstall, commandRunsOf, conditionRunsOf, howItEnded
- `stage-commands.ts`: missingCommandsOnStages, commandsWords
- `stage-commit.ts`: UPDATE_BRANCH_TOOL, ConflictHandling, BranchUpdate, ExpectedHead, stageCommitMessage, headProblem, branchKept, BRANCH_NEWS, branchUpdateWords, PublishingBranchPush, withPushWords, pushFailedWords, branchMovedWords
- `stage-context-limits.ts`: ContextLimits, StageContextLimitsOverride, effectiveStageContextLimits
- `stage-history-words.ts`: STAGE_HISTORY_READ_LIMIT, stageHistoryWords, stageRunWords, stageRunThreadRoom, standInChoiceWords, engineSwitchWords
- `stage-interruption.ts`: CutShortBy, actsNow, discardsEdits, stopsCommands, waitsForTheTurn, PauseAsker, outranks, interruptedOutcome, holdingUserWords, StageWorkClosing, closingOf
- `stage-permissions.ts`: HardSwitchOnCard, StagePermissions
- `stage-progress.ts`: StageState, WentBack, StageProgress, TaskProgress, stagesProgress
- `stage-result.ts`: STAGE_RESULT_SCHEMA, StageResultReading, readStageResult, screenshotsRefused, correctionMessage, RESULT_CORRECTION
- `stage-run-changes.ts`: StageRunChange, NewStageRun, startStageRun, heldRunChoice, endStageRun, holdStageRun, keepDecision, keepAnswers, keepGateAction, passUnasked, keepRestart, keepStartedOver, NamedEngine, engineSwitched
- `stage-run-events.ts`: StageRunStarted, StageRunThreadOpened, StageRunWaiting, StageRunEngineSwitched, StageAwaitsStandInChoice, StandInChoicesChanged, StageRunEnded, StopHeldAsPause, BudgetReached, WentBackToStage, NoRetriesLeft, RouteLimitReached, DefinitionOfDoneNotMet, GateReached, GateContinued, SentBackFromGate, GateDropped, PipelineCompleted
- `stage-run.fixtures.ts`: aStageRun
- `stage-run.ts`: StageRecommendation, StageDecision, OutOfReachStatement, StageOutcome, RefusedTurn, StandInChoice, EngineSwitch, StageInterruption, AskedInterruption, PublishedWork, BaseMoved, BudgetReached, StageSessionMove, StageTokens, NO_STAGE_TOKENS, StageRunContext, addTokens, StageOutcomeStatus, HoldingUser, CarriedFailure, GateDropReason, GatePerson, GateAction, SentBack, TaskRestart, Restarted, StartedOver, StageDecisionKind, WalkAnswer, StageRunDecision, StageRunStandIn, AgentRunDecision, GateDecisionRouting, WalkRunDecision, WalkDecisionKind, ChosenRoute, RunEnvironmentWait, EngineRetry, StageRun
- `stage-runs-file.ts`: StageRunsFileOutcome, StageRunsFileStatement, StageRunsFileRun, StageRunsFile, StageRunsFileTask, stageRunsFile
- `stage-staffing.ts`: RoleFilling, RoleFillingsByWorker, fillingKey, dutyLabel, staffedStages, dutiesToStaff, staffedRole, unstaffedWords, staffingProblems, stageStaffingProblem
- `stage-template-events.ts`: StageTemplateAdded, StageTemplateSaved, StageTemplateRemoved
- `stage-template-link.ts`: WHO_FIELD, TemplateFields, templateFields, fieldsDiffering, withTemplateFields, unlinkedStage, unlinked, unlinkedFrom, withLiveLinks
- `stage-template.ts`: StageTemplate, templateStage, storedStageTemplate, storedTemplateStage, stageTemplateProblems, proposedStageProblems, stageTemplateFlags, templateProblem, addedStageTemplate, savedStageTemplate
- `stage.fixtures.ts`: agentStage, dutyStage, scriptStage, publishStage, keptPublishStage, gate, goingBackOnFailure, straightLine
- `stage.ts`: Stage, StageKind, STAGE_KIND_NAMES, ScriptStageCommand, PUBLISH_COMMAND, isPublishStage, publishesByThePublishingMode, PublishTarget, Landing, StageSession, Effort, AgentStage, ScriptStage, PublishStage, Gate, StageWorker, stageWorker, StageWorkers, agentStageWorkers, sameWorkerNamed, commandKeysOfStage, commandKeysNamedBy, NewlyNamedWorkers, newlyNamedWorkers, mergedWorkers, NO_STAGE_WORKERS, sameAsKept
- `stages-edit-refused.ts`: StagesEditRefused
- `start-over.ts`: runsOfLatestStart, isOfEarlierStart, startOversOf, startedOverRef, workLeftTheWorkstation, startOverRecord
- `task-stages-events.ts`: TaskStagesMade, TaskStagesEdited, TaskStagesReset
- `task-stages.fixtures.ts`: implement, tests, review, publish, stages, own, roles, ranOnce
- `task-stages.ts`: TaskStages, TaskTrace, makeTaskStages, followsPipeline, isFinished, whyStagesAreKept, TaskOfStages, rolesNamedByOpenTasks, lockedStageCount, firstStageToWork, startedStageKeys, editProblems, editTaskStages
- `task-timeline-words.ts`: timelineStageName, runWords, runEnvironmentWaitWords, gateWords, decisionWords, consultationWords, pausedWords, queueWords, noRecordWords
- `task-timeline.ts`: KINDS_BY_PRIORITY, TimelineKind, TaskMove, TaskQueueStay, TaskTimes, TaskDecisionTimes, DecisionWait, TimelineTarget, TimelineStretch, TimelineStart, TimelineStage, TaskTimeline, TimelineRecords, timelineStages, taskTimeline
- `test-results.ts`: TestResultState, TestResult, latestTestResults
- `unticked-stages.ts`: LEFT_UNTICKED, TaskWithTicks, untickedStageKeys
- `usage-history.ts`: HISTORY_TASKS, StageUsage, StageUsages, PricedTokens, ModelTokens, StageRunUsage, countedTokens, stageUsages, tokensByModel, dollarsPerToken
- `wait-before-publishing.ts`: NOTHING_TO_LET_THROUGH, ONLY_THE_USER_PUBLISHES, TaskWithRoutine, waitsBeforePublishing, isWaitBeforePublishing, holdsWorkNotLetThrough, reachesPublishWithoutWaiting, withWaitBeforePublishing
- `walk-decisions.fixtures.ts`: implement, tests, usedUpRouteBack, testsWithoutLoop, aRun, failed, sentBack
- `walk-decisions.ts`: DecisionAnswer, WalkDecision, walkDecision, walkDecisionId, walkAnswerOf, asksAConsultantFirst, agentDecision, AcceptedIssue, acceptedIssues
- Tests: agent-command.full.test.ts, agent-stage-brief.full.test.ts, agent-stage-brief.test.ts, allowed-commands.test.ts, built-in-pipelines.full.test.ts, built-in-stage-templates.full.test.ts, conditions.test.ts, conflict-handling.test.ts, flow.test.ts, followed-hard-switches.full.test.ts, gate-decision.test.ts, gate.test.ts, library-pipeline-kind-defaults.test.ts, library-pipeline.full.test.ts, merge-base-first.test.ts, pipeline-walk-restart.test.ts, pipeline-walk.test.ts, pipeline.full.test.ts, pipeline.test.ts, pipelines-prompt-templates.full.test.ts, project-pipeline.full.test.ts, proposed-routes.test.ts, publish-stages.test.ts, publish.full.test.ts, publish.test.ts, route.test.ts, routes-back.test.ts, script-stage-outcome.full.test.ts, stage-boundary.test.ts, stage-budget.full.test.ts, stage-commands.test.ts, stage-commit.full.test.ts, stage-commit.test.ts, stage-context-limits.test.ts, stage-history-words.full.test.ts, stage-history-words.test.ts, stage-interruption.test.ts, stage-progress.full.test.ts, stage-result.full.test.ts, stage-result.test.ts, stage-run-changes.test.ts, stage-runs-file.test.ts, stage-staffing.full.test.ts, stage-template-link.test.ts, stage-template.full.test.ts, task-stages.full.test.ts, task-stages.test.ts, task-timeline.test.ts, test-results.full.test.ts, usage-history.full.test.ts, wait-before-publishing.test.ts, walk-decisions.full.test.ts, walk-decisions.test.ts

## ports/

- `known-people.ts`: KnownPerson, KnownPeople
- `pipeline-initiatives.ts`: PipelineInitiative, PipelineInitiatives
- `pipeline-repository.ts`: PipelineRepository
- `pipelines-ports.fixtures.ts`: RunEnvironmentDefinitionsForTests, TaskConsultationsForTests, TimelineTimesForTests, TimelineDecisionsForTests, StageRoleEnginesForTests, RoutineCapsForTests, RoleEngineCascadeForTests, ProjectDefaultsForTests, PipelineInitiativesForTests, StartedTasksForTests, aTaskRecord, TaskRecordsForTests, aPerson, KnownPeopleForTests, StageThreadMessageForTests, StageThreadMessagesForTests, StageThreadsForTests, StageDecisionsForTests, TaskUsageForTests, StageContextLimitDefaultsForTests, TaskThreadSessionsForTests, SessionPeopleForTests, TaskScreenshotsForTests, PLANNED_COMMIT, TaskGitForTests, aCommandRun, recordedRun, TaskCommandsForTests, RESOLVED_COMMIT, TaskPublishingForTests, PipelinesPortsForTestsModule
- `project-defaults.ts`: ProjectDefault, ProjectDefaults
- `project-pipeline-repository.ts`: ProjectPipelineRepository
- `role-engine-cascade.ts`: TaskSessionPlace, RoleEngineCascade
- `routine-caps.ts`: RoutineCaps
- `run-environment-definitions.ts`: RunEnvironmentDefinitionFile, RunEnvironmentDefinitionWriting, RunEnvironmentDefinitions, RunEnvironmentDefinitionCommit
- `session-people.ts`: SessionPeople
- `staffing-hold-repository.ts`: StaffingHoldRepository
- `stage-context-limit-defaults.ts`: StageContextLimitDefaults
- `stage-decisions.ts`: StageDecisionRequest, StageDecisionRouting, OpenedStageDecision, StageDecisions
- `stage-role-engines.ts`: StageRolesNamed, NewlyNamedStageRoles, TaskStageRolesMove, TaskEnginesChange, StageRoleEngines
- `stage-run-repository.ts`: StageRunThread, LeftBranch, StartedStageRun, TaskStart, TaskTokens, RanAgentStageRun, KeptStageRunEngines, StageRunRepository
- `stage-template-repository.ts`: StageTemplateRepository
- `stage-thread-messages.ts`: StageRunThreadWindow, StageThreadMessages
- `stage-threads.ts`: StageSessionSettings, StageThreadRequest, StageContextLimits, StageContextLimitPassed, StageTurn, AskedDecision, StageThread, StageSessionAhead, StageThreads
- `started-tasks.fixtures.ts`: OwnProjectsStartedTasks, ownProjectsStartedTasks
- `started-tasks.ts`: RestartingPerson, WalkTaskState, StartedTask, UsageWindowRefusal, StandInTakingOver, TaskBlocker, ResumedOrDroppedBy, StartedTasks, AutoModeMerge
- `task-commands.ts`: ScriptCommandKind, ScriptCommandResult, PublishingLine, CommandWait, TaskCommandOptions, AgentCommandOptions, TaskCommands
- `task-consultations.ts`: TaskConsultation, TaskConsultations
- `task-git.ts`: WorktreeHead, WorktreeSnapshot, WorktreeReleaseAnswer, TaskGit
- `task-publishing.ts`: TaskPublishing
- `task-records.ts`: PublishingMode, TaskCommitMessage, TaskRecord, TaskEngineStandIn, TaskRecords
- `task-screenshots.ts`: ScreenshotsAttaching, TaskScreenshots
- `task-stages-repository.ts`: TaskStagesRepository
- `task-thread-sessions.ts`: TaskThreadSessions
- `task-usage.ts`: TaskUsage
- `timeline-decisions.ts`: TimelineDecisions
- `timeline-times.ts`: TimelineTimes
