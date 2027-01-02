# Pipelines: module map

## Owns

- The Pipeline library: office-wide Pipelines (`pipelines`, built-ins in `domain/built-in-pipelines.ts`), Project Pipelines (`project_pipelines`), Stage templates (`stage_templates`) and Stage-to-template links (`templateId` in a Stage's jsonb, `LinkedStages`); `PipelineLibrary` reads, `PipelineLibraryEditor`/`StageTemplateLibraryEditor` write.
- Each Task's own Stages (`task_stages`) and the Stage interpreter: Agent, Script, Gate and Publish Stages, routes and limits, Stage runs (`stage_runs`), Gates (`GateService`), Restart from…, Start over's part, staffing holds (`staffing_holds`), the Stand-in choice (`StandInChoices`, `StandInSwitches`), conflict handling (`ResolveStageGit`).
- A Publish a branch Task's part: its unticked Stages ended Skipped as it starts (`unticked-stages.ts`) and its Publish (`PublishStage`).
- The wait before publishing of a Routine's Task (`WaitsBeforePublishing`), put in by `TaskStagesService`.
- Run history for others: `UsageHistory`, `StageResultWords`, `TaskGateRuns`, `StageRunsRunningNow`, `StageRunTotals`, `RunningStageRuns`, `StageRunEngines`, `UnfinishedStageRuns` (Work's `TaskStageRunsNow`: each Task's run with no outcome yet); `read_stage_history` (`StageHistory`).
- Agent Stage tools: `run_project_command`, `update_branch`, `choose_route`, `write_run_environment_definition`; `PIPELINES_PROMPT_TEMPLATES`. `FILES_SPACE_STAGE_TOOLS`, `INSTALLED_APP_STAGE_TOOLS`.
- Office actions: `PIPELINES_OFFICE_ACTIONS` (`restart_task_from`, `edit_task_stages`, `switch_to_stand_in`, Gate choices), the library's (`LibraryOfficeActions`) and Project Pipelines', and Prompt templates' `save_prompt_template`/`reset_prompt_template` (here, since Prompt templates can't import Engine: `import/no-cycle`).

## Talks to

- Work: `StartedTasks`, `TaskRecords`, `PipelineInitiatives`, `RoutineCaps`→`RoutineCapParks`, `TimelineTimes`; fills `TaskEngineChecks`, `TaskStageEdits`, `TaskStartOvers`, `TaskWorktreeReleases`; reacts to `TaskStarted`, `TaskResumed`, `TaskPaused`, `TaskStopped`, `AlarmSounded`, `TaskStateChanged`, `TaskPipelineConfirmed`; uses Work's `TaskLocks`.
- Conversations: `StageThreads`, `StageThreadMessages`, `StageDecisions`, `TaskThreadSessions`, `TaskUsage`→`TaskTokens`, `ProposalDrafts`, `TaskConsultations`→`ConsultationsOnTasks`, `TimelineDecisions`→`TaskDecisionTimes`, `StageContextLimitDefaults`→`ContextPolicySettingsService`; reacts to `DecisionAnswered`; fills `ProposalAppliers` (`PipelineProposals`).
- People: `KnownPeople`→`RoleCards` (`find`, `holderOf`, `dutyHolders`), `StageRoleEngines`→`PipelineRoleCapabilityChecks`, `RoleEngineCascade`; fills `PipelineRoleSources`; reacts to `RoleLetGo`, `DutyHolderChanged`.
- Projects: `TaskGit`, `TaskCommands`, `TaskPublishing`→`TaskWorktrees`, `ProjectDefaults`→`ProjectService`. Run environments: `RunEnvironmentDefinitions`. Engine: `ModelPrices`, `EngineModels`, `EngineSessions.standInFor`. Busy work: `BusyWork`, `ScheduledExitHold`.
- Others read `PipelineLibraryModule` (library) and `UsageHistoryModule` (history), never `PipelinesModule`. Bindings in [app.module.ts](../../app.module.ts).

## Traps

- A run's paused error, a switch's `standInFor.reason` and the stand-in switch result carry the reset as a time mark; `read_stage_history`, the Brief's earlier results and Office tool answers word marks in UTC. `engineSwitchWords` takes how to word the reset.
- `UsageHistoryModule` must never depend on a port bound to Work (Work imports it). `latestTasksUsage` reads only usage columns: whole runs blocked the event loop.
- `EventBus.publish` waits for handlers, so walks go on apart (`walkInBackground`).
- An edit of a Task's Stages and each run's start take one per-Task lock (`TaskStagesService.holding`); the walk reads them afresh each move. Take `TaskLocks` before it, never inside.
- The walk is replayed from the runs (`nextMove`): Gate actions, answers, restarts and route counts are data on runs, never stored counters. Read runs through `runsOfLatestStart`.
- Run fields several hands change go through `StageRunRepository.update(runId, change)` (`FOR UPDATE`, `stage-run-changes.ts`); never write them from an earlier copy.
- An answer is kept before the Task moves; `walkingOn` retries after `WALK_ON_AGAIN_AFTER_MS`, and bootstrap walks every Task Waiting on you.
- A walk's failure must schedule a retry (`retryWalkLater`), never only a log, or the Task sits In progress, idle.
- Walk Decision ids come from run and kind (`walkDecisionId`), so a re-ask after a crash opens none twice.
- Read Stages through `asFlow` wherever runs meet them (converts plain lists, kept `onFailure`, Script `publish` Stages, the conflict chain). `conflictOnlyStages` are passed over by "Continue" checks; the web's copy is `shell/pipelines/flow/conflict-chain.ts`.
- A Stage names a Role or a duty: read who works it through `stageWorker`, never `stage.role`; `staffedStages` keeps a started Stage's person (`stage_runs.role_key`).
- `commandKeysNamedBy` is the one source of command keys a Stage list runs (narrowed `permissions.commands` count); every missing-command check reads it.
- `stageProjectCommands` (`allowed-commands.ts`) is the one source of a Stage's allowed commands; only a key is refused, a written line goes by the session's rules.
- `StageCommandRuns`: no command outlives its run; calls before `begin`/after `end` are refused.
- Library names span both tables and are checked under the `LIBRARY` lock; every write to either takes it. Removing a template takes `STAGE_TEMPLATES` then `LIBRARY`; never the other order.
- `project_pipelines.project_id` has no foreign key; a future Project removal must remove its Project Pipelines through an event.
- `publish-a-branch` is a built-in a Project names by default (`pipelineForPublishingABranch`, null = it): `pipelineUse` counts a Project with no setting as naming it, the library refuses removing it or a save that drops its Publish Stage (`publishStageProblems`). Its Review the diff Gate is a template added last, never by the Pipelines' flatMap.
- Built-ins live twice (code and migration seeds, compared by tests): a built-in change needs a migration. Tests make Pipelines of unique names, never changing a built-in (shared database).
- `HEAD` after Publish is the `merged` Publication's `head`, never its `commit`. After `update_branch` read `expected` from the run's `headCommit`. Only `StageGit.start` accepts a moved HEAD.
- Word a commit of a run's work through `StageGit.commitMessageOf`.
- Undefined `changedFiles` (before 0161), `runEnvironmentWaits` and `engineRetries` (before 0298) is "not recorded", never "none"; a condition command's wait lies after its run's end.
- Command outputs (`command_outputs`) are read only by their route; `list` leaves them out.
- A running Script Stage's live log (`StageRunLogs`, never under `stage-runs/`, read-only in a run environment) is removed as the run ends; `office.ts` sweeps leftovers at start.
- `read_stage_history` never reads a file or transcript.
- Publishing Tasks hold `InitiativeBranchStages` per Stage; `EndedTaskWorktrees` removes a Done or Dropped Task's worktree (aborting a Dropped Task's merge first) and sweeps at start-up unawaited, both only logging; `releaseNow` is the same step throwing, release_worktree's through `TaskGit.releaseWorktree` with Work's row.
- Unticked Stages: `StartedTask.publishBranch.skippedStageKeys` (Work's Task), read through `untickedStageKeys`, never for a Publish Stage. The walk saves the run ended Skipped and tells its events outside the per-Task lock; staffing and missing-command checks pass them by; a skipped Gate run never waits (`afterGate`, `waitingGateRun`).
- A Publish a branch Task's Publish (`madeFor` `publish-branch`) runs no publishing line and goes through `TaskPublishing.publish` like any Task (a conflict ends Conflict naming the target, with no Resolve chain); its end, Done or Dropped, removes the worktree and keeps the source branch (`EndedTaskWorktrees`, `TaskGit.releaseSourceBranch`).
- `publishTarget`, `permissions` and `contextLimits` may be absent on stored Stages: never require them.
- Decisions' answers are read only through Conversations' `stageAnswerOf`, never the form.
- Interruption ranks: Stop > alarm > `usage-window` > pause; `restart` keeps edits; only Stop discards. Work's `TaskPaused` for a usage window is ignored (the runner held it).
- A `handing_over` result is valid only while `contextLimitPassed()` is set.
- `PostgresPipelineRepository`/`PostgresProjectPipelineRepository` reads go through platform `readOnce`; writes through `forgettingReads`.
- Rollback (accepted): flows with routes back and no `onFailure`, `publish` Stages, `mergeBaseFirst`, choice routes and Not taken runs can't be walked by the previous release; stored data is never rewritten. Saves still write `place` beside positions and keep `optional`.
- Migration `0224` refuses while any `stages` is null; only the user's save clears `broken_before_update`.
- A test saving a Prompt template text starts with `startPipelinesApplicationWith` and `PromptTemplateRepositoryForTests`.
- Metrics carry names, never ids.
- Open: after Publish removes the worktree, a message to the Task's planning Thread opens a session in a missing folder.

## Spec

- [2.3 Pipelines](../../../../../docs/spec/2.3-pipelines.md), [2.3.1 Stages](../../../../../docs/spec/2.3.1-stages.md), [2.3.2 Flows](../../../../../docs/spec/2.3.2-flows.md), [2.3.3 Gates and checks](../../../../../docs/spec/2.3.3-gates-and-checks.md)
- [2.3.4 Publish](../../../../../docs/spec/2.3.4-publish.md), [2.3.5 Library](../../../../../docs/spec/2.3.5-library.md), [2.4.5 Stopping and restarts](../../../../../docs/spec/2.4.5-stopping-and-restarts.md), [2.8 Fire alarm](../../../../../docs/spec/2.8-fire-alarm.md)
- [5.4.6 Stand-in Engines](../../../../../docs/spec/5.4.6-stand-in-engines-and-usage-windows.md), [2.5 Context policy](../../../../../docs/spec/2.5-context-policy.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

AlarmResumes, PipelineLibrary, StageTemplateLibrary, StageResultWords, TaskGateRuns, TaskStagesService, UsageHistory, StageRunTotals, RunningStageRuns, StageRunEngines, UnfinishedStageRuns, StageRunLogs, StageRunsRunningNow, StandInChoices, WaitingStandInChoice, RanAgentStageRun, StartedStageRun, StageUsage, StageUsages, DefinitionOfDoneNotMet, GateContinued, GateDropped, GateReached, NoRetriesLeft, PipelineCompleted, RouteLimitReached, SentBackFromGate, StageAwaitsStandInChoice, StageRunEnded, StageRunStarted, StandInChoicesChanged, WentBackToStage, TaskStagesEdited, TaskStagesMade, agentStageWorkers, StageWorkers, PipelineRoutines, PipelineLibraryModule, PipelinesModule, UsageHistoryModule, StageDecisions, TaskCommands, TaskUsage, TaskGit

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: AlarmResumes, PipelineLibrary, PipelineLibraryModule, PipelinesModule, RunningStageRuns, StageResultWords, StageRunEnded, StageRunEngines, StageRunLogs, StageRunTotals, StageRunsRunningNow, StandInChoices, TaskGateRuns, TaskStagesService, UnfinishedStageRuns, UsageHistory, UsageHistoryModule
- `apps/service/src/modules/activity`: GateContinued, GateDropped, GateReached, SentBackFromGate, StageRunEnded, StageRunStarted
- `apps/service/src/modules/notifications`: DefinitionOfDoneNotMet, GateContinued, GateDropped, GateReached, NoRetriesLeft, RouteLimitReached, SentBackFromGate, StageRunEnded, StageRunStarted, StandInChoicesChanged, TaskStagesEdited
- `apps/service/src/modules/routines`: PipelineLibrary, PipelineRoutines, StageWorkers, agentStageWorkers

## Domain events

- `domain/pipeline-library-events.ts`: PipelineAdded, PipelineSaved, PipelineRemoved
- `domain/stage-run-events.ts`: StageRunStarted, StageRunThreadOpened, StageRunWaiting, StageRunEngineSwitched, StageAwaitsStandInChoice, StandInChoicesChanged, StageRunEnded, StopHeldAsPause, BudgetReached, WentBackToStage, NoRetriesLeft, RouteLimitReached, DefinitionOfDoneNotMet, GateReached, GateContinued, SentBackFromGate, GateDropped, PipelineCompleted
- `domain/stage-template-events.ts`: StageTemplateAdded, StageTemplateSaved, StageTemplateRemoved
- `domain/task-stages-events.ts`: TaskStagesMade, TaskStagesEdited, TaskStagesReset

## HTTP routes (under `/api`)

- `POST /pipelines/check`: PipelineLibraryController.check
- `GET /pipelines/library/needs-fixing`: PipelineLibraryController.needingFixing
- `GET /pipelines/:id/use`: PipelineLibraryController.use
- `GET /pipelines`: PipelinesController.list
- `GET /pipelines/:id`: PipelinesController.read
- `POST /project-pipelines/check`: ProjectPipelineLibraryController.check
- `GET /project-pipelines/check/needs-fixing`: ProjectPipelineLibraryController.needingFixing
- `GET /project-pipelines/:id/use`: ProjectPipelineLibraryController.use
- `GET /project-pipelines`: ProjectPipelinesController.list
- `GET /project-pipelines/:id`: ProjectPipelinesController.read
- `POST /stage-templates/check`: StageTemplateLibraryController.check
- `GET /stage-templates/:id/linked-stages`: StageTemplateLibraryController.linked
- `GET /stage-templates`: StageTemplatesController.list
- `GET /stage-templates/:id`: StageTemplatesController.read
- `GET /stand-in-choices`: StandInChoicesController.list
- `GET /tasks/:id/engine-cascade`: TaskEngineCascadeController.read
- `GET /tasks/:id/stages`: TaskStagesController.read
- `GET /tasks/:id/timeline`: TaskStagesController.timeline
- `GET /tasks/:id/stage-runs/:runId/command-outputs`: TaskStagesController.commandOutputs
- `GET /tasks/:id/stage-runs/:runId/live-output`: TaskStagesController.liveOutput
- `POST /tasks/:id/stages/check`: TaskStagesController.check

## Tables

- `adapters/postgres/pipelines.schema.ts`: pipelines
- `adapters/postgres/project-pipelines.schema.ts`: project_pipelines
- `adapters/postgres/staffing-holds.schema.ts`: staffing_holds
- `adapters/postgres/stage-runs.schema.ts`: stage_runs
- `adapters/postgres/stage-templates.schema.ts`: stage_templates
- `adapters/postgres/task-stages.schema.ts`: task_stages

## Files

[FILES.md](FILES.md) lists every file with what it exports.
