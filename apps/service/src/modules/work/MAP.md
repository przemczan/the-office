# Work: module map

## Owns

- Tasks (states, Kind, priority, Tags, Description, Plan, Definition of Done, Pipeline id, dependencies, Archive mark, commit message, pull request end, History), Ideas, waits, Roadmaps, Initiatives (shaping, planning Threads, Project Pipelines, Short name, branches, Pause), Attachments (of an Idea, Initiative, Task or Thread).
- A Task's Target branch (`tasks.target_branch`, none = the base branch; `TargetBranches` lists the picker's choices).
- Check yourself lists (`CheckYourselfService`): `TaskService.complete` saves one; `openedFrom` links its Bug.
- Start, the Office-wide queue, Usage estimates, Office limits and engine caps (`work_settings`, `engine_caps`), Experiments' `FreeDesks` and `OwnCapHolds`, the fire alarm, Saved views, Saved Drop reasons, the full-text search.
- Off-board Tasks (`off-board-task.ts`, `madeFor`): Onboard, Set up the run environment, Set up test targets, Conflict resolution; Publishing and Publish a branch Tasks.
- CI failure Tasks: `CiFailureTaskOpenings`, and `CiFailureOfficeTools` (Not the code's).
- Planner, shaper and asking Threads' Briefs (`WORK_PROMPT_TEMPLATES`), Days, Ways back, Branch cleanup, engine overrides and per-person settings.
- Actions: `WorkOfficeActions`, `WorkSettingsOfficeActions` (limits, Usage).
- Files space links and copies (`FilesSpaceLinkService`), Mentions (`HandoverNoteMentions` for notes), Linked from (`WorkLinkedFrom`), an Agent's changes on History (`FilesSpaceWorkChanges`).

## Talks to

- Pipelines: `StartedTasks`→`TaskService`, `TaskGates`→`TaskGateRuns`, `StageResults`→`StageResultWords`, `UsageHistory`, `TaskStageRunsNow`→`UnfinishedStageRuns` (through `UsageHistoryModule`, never `PipelinesModule`); `PipelineInitiatives`→`InitiativeService.withPipelines`; `KnownPipelines`→`PipelineLibrary`.
- The Tool shelf fills `ToolStartHolds`; Pipelines fills `TaskStageEdits`, `TaskEngineChecks`, `TaskStartOvers`, `TaskWorktreeReleases`.
- Projects: `KnownProjects`→`ProjectService`, `ProjectWorktrees`→`TaskWorktrees`, `TaskPullRequests`→`PullRequestRecords`, `TaskCiFailures`→`CiFailures`, `ProjectBranchDeletions`→`BranchDeletions`, `ProjectInitiativeBranches`→`InitiativeBranches`, `ProjectBranchPublications`→`BranchPublicationChecks`, `NewProjects`→`ProjectsFromRepositories`.
- Projects, git state: `ProjectGitStates`→`GitStates`, `ProjectGitStateOperations`→`GitStateOperations` (`ofTask`: a Task's History).
- Projects, filled by Work: `TaskBases`, `IssueTasks`, `CiFailureTasks`, `TestTargetsSetUpTasks`; Work calls `IssueWriteBack`, listens to `PullRequestMerged/Closed/Reopened` (`PullRequestOutcomes`).
- People: `KnownPeople`→`RoleCards` (`holderOf`, `dutyHolders`), `KnownEngineCascade`→`EngineCascade`; registers on `AvatarSources`; People reads the overrides through `WorkEngineLevelsModule` (database only).
- Conversations: `SessionPeople`/`SessionTasks`/`SessionInitiatives`→`SessionThreads`, `TaskThreads`/`InitiativeThreads`→`WorkThreads`, `ThreadTurns`→`ConversationsThreadTurns` (in memory), `IdeaCards`→`ThreadCards`, `TaskDecisions`→`DecisionService`, `ProposalDrafts`→`ProposalService`.
- Conversations, filled by Work: `ProposalAppliers` (Bug Tasks, Office limit, Projects, Initiatives), `MessageImages`, `FireAlarmInThreads`, `WorkRecords`.
- Engine: `AccountWindows`→`UsageWindowState`, `DayUsage`, `ModelPrices`, `AccountWindowRatios`→`UsageWindowSamples`, `EngineModels`, `EngineReferenceLock`, `EngineSettingsChecks`, `officeActionTool`; `engineThroughStandIns`, `engineToRunOn` from its index only.
- Shelf tools creates through `IdeaService` and `TaskService`, as a `Creator` of kind `tool`; never import it.
- Notifications: `DayOutcomes`→`DayFigures` (`DayFiguresModule`), `ReadyAfterWaits`→`WaitService`; it reads the alarm by `FireAlarmService.read`. Busy work: `ScheduledExitHold` is a Start wait. Devices: the `TaskConnectedDevices` registry. Activity: `OnboardingService`.
- Bindings: [app.module.ts](../../app.module.ts); `office.ts` starts archiving, `DroppedInitiativeTasks`, `DroppedTaskDecisions.closeLeftOpen`, `PlanningAfterRestart`, `UsageWindowResumes`, Branch cleanup and the first queue release.

## Traps

- No imports between Work and Files: `ThreadWorkPlaces`, `ThreadWorktrees`, `AttachmentContentsOfWork` fill Files' ports by shape; `src/files-space-work-registration.ts` wires the rest (link source, Linked from, changes, `StageRunEnded`, Search's `FilesSpaceEntriesFound`, else empty).
- Mentions are written in the text's transaction, a Handover note's once per Stage run; a Mention keeps its first writer. Only a user's link widens `WorkPlaces`. Links and Mentions match by entry id.
- No git inside a database hold: `InitiativeBranching` makes branches first, judges in the hold, removes what it made on failure (`KeyedLocks`); Projects uses `createRef`, never `setRef`. `holdsUnpublished` too runs before the hold.
- Hold order: the Initiative's row, dependencies, then Task rows in id order (`updateWithTasks`, `changeDependencies`, `changeTask`); `retriedTransaction` reruns deadlocks.
- Only `queue-order.ts` orders the queue.
- `queue_stays` (for the Timeline) is written only beside `queue`'s rows; a stay the release before ended has no `left_at`.
- Start, releases and queue changes hold Starts (`holdStarts`); the fire alarm is read on that hold's transaction (`heldFireAlarm`), never a second one.
- Dependency changes, waits, shaping and `capturePlaced` take one lock, then a Roadmap row, and read every Task (`wait-rows.ts`); never `update`, or two close a cycle. Roadmap swaps ride shaping's transaction.
- Moves outside `NEXT_STATES` (Shaping→Backlog by Confirm, Ready→Planning by a changing Save) ride on the saved event as `leftReady`.
- A user's removal of Attachments is `AttachmentService.removeAll` (kept in `attachment_removals`); `remove(id)` is housekeeping: no check, no History.
- `task_state_changes` is written only from a `TaskChange`'s `stateChange` (`saveTask`, `insertTask`, `saveStarted`): any new change of a Task goes through them. Move reads the planning history there.
- `pausedBy` (`alarm`, `initiative`, `usage-window`) and `madeFor` are single fields, never flags. `resumeTaskAtReset` no-ops once the window doesn't pause the Task.
- `firstAgentStage` must count a Stage naming only a duty; read duties by `withDutiesHeld` (one `dutyHolders` read).
- Search: a field and the query split alike (`search-vector.ts`, `searchWords`); change both.
- `AttachmentFiles.replace` keeps `<id>.previous` until the row is updated, one Task at a time; its route sends `no-cache`.
- Shared test state: `work_settings`, `engine_caps`, the queue, the fire alarm. Use `ownProjectsQueue`; drop queued Tasks after.
- `WorkPortsForTestsModule` fakes `UsageHistory`, `ModelPrices` and `AccountWindowRatios`, so no test reads `stage_runs`.
- A Start's weighing (`startReasons`, `startTask`, `releaseQueue`, `StartsSinceReading.record`) uses `usageOnStandIns`; a release, one `UsageEstimates.estimator`; only `saveStarted` sets `usage_estimate_at_start`.
- A Task of an Initiative with a Pipeline never falls back to the base branch: `taskBranchBase` refuses without the branch. A Publishing Task's branch is the Initiative's; never name `office/<task>` for it. `tasks_open_publishing_task_per_project` catches racing settles.
- Prompt template texts load at use (`PromptTemplates.textsOf`), never in a constructor.
- `find` goes through `readOnce` (shared within a GET: never change them); writes through `forgettingReads`. Sum up Tasks by `countedByInitiative`, not `inInitiatives`.
- Text a Shelf tool wrote is marked as data for Agents (`tool-written.ts`).
- Author jsonb may be `{kind:"user"}` with no `user`: read it via `authorOf`/`causeOf`. A creator may be a tool: `creatorOf`.
- Rollback: the old `planning_*` columns, `tasks.model`, `tasks.auto_mode` and `initiative_planning_threads.auto_mode` are still written for the release before (`toInitiativeRow`, `taskRowUpdate`), never read; it doesn't read `initiatives.auto_mode`, `tasks.own_auto_mode` or `auto_mode_changes`.
- A Routine's cap (`exceededRoutineCaps`) is apart from `exceededCaps`, whatever is ticked; `routineRun.usageCapLifted` ends it.
- `AutoStarts` never passes `usageCaps` or `limits`. `queuedBy` may be `auto-mode` or `routine`.
- Parked is never written as a state: a row is `paused` with `parked_at`, a History move `paused` with `from_parked`/`to_parked`. Query Paused or Parked through `inTaskStates`, never `inArray(tasks.state, …)`.
- `CiFailureTaskOpenings.open` reruns for the same id: each step does only what is missing. It plans by `planInItsAutoMode`, which leaves the remembered default.
- An engine override is read, checked and written under `EngineReferenceLock`, published after.
- Ways back, Resume, Restart from…, Drops, Start, Make a plan, Plan with, start_planning and `TaskGitState` hold `TaskLocks` (an Initiative's Drop or Pause: `runAll`); publish after, or a subscriber inherits the hold (`AutoAcceptance` takes none).
- The office day comes from `platform/office-day.ts`; `DayFiguresModule` doesn't import Work.
- A pull request's end is kept idempotently by outcome and number.

## Spec

- [2.1 Work](../../../../../docs/spec/2.1-work.md), [2.1.2 Ideas](../../../../../docs/spec/2.1.2-ideas-and-attachments.md), [2.1.3 Tasks](../../../../../docs/spec/2.1.3-tasks.md)
- [2.1.4 Initiatives](../../../../../docs/spec/2.1.4-initiatives.md), [2.1.5 Start](../../../../../docs/spec/2.1.5-planning-and-start.md), [2.1.6 Board](../../../../../docs/spec/2.1.6-board-and-search.md), [2.1.7 Roadmaps](../../../../../docs/spec/2.1.7-roadmaps.md)
- [2.8 Fire alarm](../../../../../docs/spec/2.8-fire-alarm.md), [5.4.5 Engines](../../../../../docs/spec/5.4.5-engines-and-cascade.md), [5.4.6 Stand-ins](../../../../../docs/spec/5.4.6-stand-in-engines-and-usage-windows.md), [5.5 Git](../../../../../docs/spec/5.5-git-and-isolation.md), [6 Permissions](../../../../../docs/spec/6-permissions-and-safety.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

AutoModes, taskAutoMode, AutoModeSource, TaskAutoMode, FileJudgements, FileJudgement, AttachmentContentsOfWork, AttachmentReadings, ReadAttachment, RecordWithAttachments, ATTACHMENT_SIZE_LIMIT, SCREENSHOT_SIZE_LIMIT, AttachmentRefused, FireAlarmService, IdeaService, InitiativeService, InitiativeArchiving, BranchCleanup, DroppedInitiativeTasks, DroppedTaskDecisions, PlanningAfterRestart, DailyCaps, EngineUses, EngineUse, OfficeLimits, OffBoardTaskReader, OffBoardTasks, OnboardingService, isOffBoardTask, OffBoardTask, OffBoardTaskKind, OffBoardTaskStart, OffBoardTaskStatus, ProjectOffBoardTasks, toOffBoardTaskResponse, toOffBoardTaskStartResponse, toProjectOffBoardTasksResponse, QueueService, RoadmapService, RunEnvironmentSetUps, DoneTaskEstimates, TaskTimelineTimes, StageScreenshots, FilesSpaceEntries, FilesSpaceEntriesFound, FilesSpaceEntriesFoundSource, FilesSpaceEntryFound, HandoverNoteMentions, WorkLinkedFrom, WorkLinkPlace, WorkPlaceRef, FilesSpaceWorkChanges, FilesSpaceChangeNotice, FilesSpaceEntrySource, FilesSpaceFileCopy, FolderReading, ThreadWorkPlaces, ThreadWorktrees, ThreadWorkPlacesOfWork, ThreadWorktree, TaskArchiving, connectedDeviceLine, TaskConnectedDevices, TaskConnectedDevice, TaskConnectedDevicesLister, RoutineTasks, RoutineTaskOpened, RoutineTaskOpening, RoutineTaskStandings, RoutineTaskStanding, RoutineTaskStatus, TaskRecords, EngineStandIn, TaskParks, TaskParkRefusals, TaskStageEdits, TaskStageEditLookup, ToolStartHolds, ToolStartHoldLookup, ToolStartHold, TaskWorktreeReleases, WorktreeReleaseRefused, ReleasedWorktree, WorktreeReleaseRequest, WorktreeReleaseWork, TaskStartOvers, StartOverWork, StartedOverWork, StartingOverUser, TaskEngineChecks, TaskEngineChange, TaskEngineCheck, TaskEngineLevels, TaskEngineMove, ChangedSince, FieldChange, ToolIdeaChange, ToolTaskChange, ToolCreator, StartService, TaskService, WorkEngineLevels, ConversationsThreadTurns, WorkEngineLevelsModule, FreeDesks, DeskTaker, OwnCapHolds, OwnCapWeighing, OwnCapHold, RoutineCapParks, UsageWindowResumes, WaitService, AttachmentAdded, AttachmentMoved, AttachmentRemoved, AttachmentReplaced, IdeaCaptured, IdeaDropped, IdeaEdited, IdeaRestored, IdeaShaped, IdeaShapedIntoInitiative, AlarmSounded, AllClearGiven, WaitAdded, WaitRemoved, WaitsChangedOnShaping, InitiativeCreated, InitiativeStateChanged, IdeaRefused, InitiativeNotFound, initiativeBranchOf, OfficeWideLimitChanged, UsageSettingsChanged, TaskLeftQueue, QueueOrderChanged, TaskNotStartedInAutoMode, TaskQueued, TaskQueueReasonsChanged, RoutineTaskNotStarted, TaskAddedToInitiative, TaskCreated, TaskDiscarded, TaskDefinitionOfDoneConfirmed, TaskDefinitionOfDoneProposed, TaskDefinitionOfDoneSaved, TaskDependencyRemoved, TaskParked, TaskPaused, UsageWindowRefusal, TaskPipelineConfirmed, TaskMovedToProject, TaskPipelineProposed, TaskPlanConfirmed, TaskPlanProposed, TaskPlanSaved, TaskPriorityChanged, TaskTagsChanged, TaskReopened, TaskReordered, TaskResumed, TaskAutoModeMerged, TaskStarted, TaskStartedOver, TaskStateChanged, TaskStopped, TaskTakenOutOfInitiative, TaskWentOnOnStandIn, TaskRefused, TaskState, LEFT_THE_WORKSTATION, STARTED_STATES, TASK_STATE_NAMES, WorkModule, TaskLocks, TaskLocksModule

## Domain events

- `domain/attachment-events.ts`: AttachmentAdded, AttachmentReplaced, AttachmentMoved, AttachmentRemoved, FilesSpaceLinkAdded
- `domain/fire-alarm-events.ts`: AlarmSounded, AllClearGiven
- `domain/idea-events.ts`: IdeaCaptured, IdeaEdited, IdeaShaped, IdeaShapedIntoInitiative, IdeaDropped, IdeaRestored
- `domain/initiative-events.ts`: InitiativeCreated, InitiativeStateChanged, InitiativeBranchDeleted, InitiativeArchived, InitiativeRestored, InitiativeOutcomeWritten, InitiativePipelineChosen, InitiativePipelinesSet, InitiativeEngineOverrideSet, InitiativeAutoModeSet, InitiativeShortNameWritten, InitiativeBranchMade, InitiativePaused, InitiativeResumed, InitiativePlanningStarted
- `domain/office-limit-events.ts`: OfficeWideLimitChanged, ArchivePeriodChanged, UsageSettingsChanged
- `domain/queue-events.ts`: TaskQueued, TaskLeftQueue, TaskNotStartedInAutoMode, TaskQueueReasonsChanged, QueueOrderChanged
- `domain/roadmap-events.ts`: RoadmapChanged
- `domain/saved-drop-reason-events.ts`: SavedDropReasonAdded, SavedDropReasonRenamed, SavedDropReasonRemoved, SavedDropReasonUsed
- `domain/saved-view-events.ts`: SavedViewSaved, SavedViewRemoved
- `domain/task-events.ts`: TaskCreated, TaskDiscarded, TaskStateChanged, TaskArchived, RoutineTaskNotStarted, TaskRestored, TaskPriorityChanged, TaskTitleChanged, TaskKindChanged, TaskTargetBranchChanged, TaskEngineOverrideSet, TaskAutoModeSet, TaskInitiativeAutoModeChanged, TaskInitiativeEngineOverrideChanged, TaskBugDetailsChanged, TaskDescriptionChanged, TaskCommitMessageChanged, TaskCheckYourselfChanged, TaskAutoModeMerged, TaskBranchDeleted, TaskPullRequestEnded, TaskPullRequestReopened, TaskTagsChanged, TaskReordered, TaskPlanProposed, TaskPlanSaved, TaskMovedToProject, TaskPlanConfirmed, TaskDefinitionOfDoneProposed, TaskDefinitionOfDoneSaved, TaskDefinitionOfDoneConfirmed, TaskPipelineProposed, TaskPipelineConfirmed, TaskMarkedPlanned, TaskAcceptedInAutoMode, TaskMarkedReadyAsItStands, TaskRewrittenInInitiative, TaskPaused, TaskParked, TaskStopped, TaskHeldAtAllClear, TaskResumed, TaskWentOnOnStandIn, TaskDependencyAdded, TaskDependencyRemoved, TaskAddedToInitiative, TaskTakenOutOfInitiative, TaskStarted, TaskStartedOver, TaskReopened
- `domain/wait-events.ts`: WaitAdded, WaitRemoved, WaitsChangedOnShaping

## HTTP routes (under `/api`)

- `GET /settings/archive-period`: ArchivePeriodController.read
- `GET /ideas/:id/attachments`: AttachmentsController.listOfIdea
- `GET /initiatives/:id/attachments`: AttachmentsController.listOfInitiative
- `GET /tasks/:id/attachments`: AttachmentsController.listOfTask
- `POST /ideas/:id/attachments/links`: AttachmentsController.addLinkToIdea
- `POST /initiatives/:id/attachments/links`: AttachmentsController.addLinkToInitiative
- `POST /tasks/:id/attachments/files-space-links`: AttachmentsController.addFilesSpaceLinksToTask
- `POST /tasks/:id/attachments/files-space-copies`: AttachmentsController.addFilesSpaceCopiesToTask
- `GET /attachments/:id/content`: AttachmentsController.content
- `POST /attachments/remove`: AttachmentsController.remove
- `GET /settings/auto-mode`: AutoModeController.read
- `GET /tasks/:id/branch`: BranchDeletionsController.taskBranch
- `GET /tasks/:id/branch-deletion`: BranchDeletionsController.taskPreview
- `POST /tasks/:id/branch-deletion`: BranchDeletionsController.deleteTaskBranch
- `GET /initiatives/:id/branches`: BranchDeletionsController.initiativeBranches
- `GET /initiatives/:id/projects/:projectId/branch-deletion`: BranchDeletionsController.initiativePreview
- `POST /initiatives/:id/projects/:projectId/branch-deletion`: BranchDeletionsController.deleteInitiativeBranch
- `GET /tasks/:taskId/check-yourself`: CheckYourselfController.read
- `PUT /tasks/:taskId/check-yourself/:number/tick`: CheckYourselfController.tick
- `GET /days/:day`: DaysController.read
- `GET /fire-alarm`: FireAlarmController.read
- `POST /fire-alarm/all-clear`: FireAlarmController.allClear
- `GET /tasks/:id/git-state`: GitStateController.ofTask
- `GET /initiatives/:id/git-state`: GitStateController.ofInitiative
- `GET /projects/:id/git-state`: GitStateController.ofProject
- `POST /ideas`: IdeasController.capture
- `GET /ideas`: IdeasController.list
- `GET /ideas/:id`: IdeasController.read
- `GET /ideas/:id/history`: IdeasController.history
- `GET /initiatives`: InitiativesController.list
- `GET /initiatives/archived`: InitiativesController.archived
- `GET /initiatives/:id`: InitiativesController.read
- `GET /initiatives/:id/history`: InitiativesController.history
- `PUT /initiatives/:id/pipelines`: InitiativesController.setPipelines
- `POST /initiatives/:id/shaping`: InitiativesController.shape
- `POST /initiatives/:id/planning`: InitiativesController.plan
- `POST /initiatives/:id/plan-with`: InitiativesController.planWith
- `GET /projects/:id/off-board-tasks`: OffBoardTasksController.ofProject
- `GET /settings/office-wide-limit`: OfficeLimitsController.read
- `GET /onboardings`: OnboardingsController.list
- `GET /roles/:roleKey/tasks`: PersonTasksController.list
- `GET /projects/:projectId/publish-a-branch`: PublishABranchController.choices
- `GET /queue`: QueueController.list
- `GET /roadmaps`: RoadmapsController.list
- `GET /roadmaps/:roadmapId`: RoadmapsController.read
- `GET /drop-reasons`: SavedDropReasonsController.list
- `GET /saved-views`: SavedViewsController.list
- `GET /search`: SearchController.everything
- `POST /tasks`: TasksController.create
- `GET /tasks`: TasksController.list
- `GET /tasks/archived`: TasksController.archived
- `GET /tasks/readiness`: TasksController.readinessOnTheBoard
- `GET /tasks/:id`: TasksController.read
- `GET /tasks/:id/history`: TasksController.history
- `PUT /tasks/:id/caused-by`: TasksController.changeCausedBy
- `PUT /tasks/:id/found-in-version`: TasksController.changeFoundInVersion
- `PUT /tasks/:id/tags`: TasksController.changeTags
- `GET /tasks/:id/readiness`: TasksController.readiness
- `GET /tasks/:id/start`: TasksController.startCheck
- `GET /tasks/:id/ways-back`: TasksController.waysBackOf
- `GET /tasks/:id/target-branches`: TasksController.targetBranchChoices
- `GET /tasks/:id/move`: TasksController.moveCheck
- `GET /projects/:id/test-targets/set-up-task`: TestTargetsSetUpsController.read
- `GET /usage-estimates`: UsageEstimatesController.list
- `GET /settings/usage`: UsageSettingsController.read
- `GET /settings/usage/today`: UsageSettingsController.today
- `GET /waits`: WaitsController.list

## Tables

- `adapters/postgres/files-space-links.schema.ts`: files_space_links, work_files_space_mentions, files_space_changes
- `adapters/postgres/fire-alarm.schema.ts`: fire_alarm
- `adapters/postgres/queue.schema.ts`: queue, queue_stays
- `adapters/postgres/roadmaps.schema.ts`: roadmaps, roadmap_items, roadmap_item_changes
- `adapters/postgres/saved-drop-reasons.schema.ts`: saved_drop_reasons
- `adapters/postgres/saved-views.schema.ts`: saved_views
- `adapters/postgres/waits.schema.ts`: waits, wait_changes
- `adapters/postgres/work-settings.schema.ts`: work_settings, engine_caps
- `adapters/postgres/work.schema.ts`: ideas, initiatives, initiative_planning_threads, tasks, check_yourself_statements, task_state_changes, record_edits, later_record_edits, attachment_removals, auto_mode_changes, auto_mode_actions, attachments, attachment_texts

## Files

### ./

- `attachments.controller.fixtures.ts`: attachmentsHttp
- `check-yourself.controller.fixtures.ts`: YOURS, OUT_OF_REACH, checkYourselfHttp, parsed
- `index.fixtures.ts`: ownProjectsQueue, workModuleForTests
- `initiatives.controller.fixtures.ts`: aProjectId, initiativesHttp
- `search.controller.fixtures.ts`: NONE_IN_OTHER_PROJECTS, searchHttp
- `task-locks.module.ts`: TaskLocksModule
- `task-thread-records.fixtures.ts`: aPersonsThread, taskThreads
- `tasks.controller.fixtures.ts`: TasksHttpTest, MY_PLAN, nothing, blockedBy, HOUR, MANY_REQUESTS_TEST_MS, tasksHttp
- `work-application.fixtures.ts`: WorkApplication, startWorkApplication, START_OVER_WORK_FOR_TESTS, WORKTREE_RELEASE_FOR_TESTS, workModuleForTests, webEventsOf, sendJson
- `work-engine-levels.module.ts`: WorkEngineLevelsModule
- `work.module.ts`: WorkModuleOptions, WorkModule

### adapters/conversations/

- `bug-task-proposals.ts`: BugTaskProposals
- `calling-rule.ts`: withCallingRule
- `conversations-thread-turns.ts`: ConversationsThreadTurns
- `fire-alarm-for-threads.ts`: FireAlarmForThreads
- `initiative-branch-reads.ts`: initiativeBranchReads
- `initiative-proposals.ts`: InitiativeProposals
- `initiative-thread-records.ts`: SHAPING_OFFICE_TOOLS, INITIATIVE_PLANNING_OFFICE_TOOLS, InitiativeThreadRecords
- `mentioned-work-records.ts`: MentionedWorkRecords
- `office-limit-proposals.ts`: OfficeLimitProposals
- `project-proposals.ts`: ProjectProposals
- `task-thread-records.ts`: PLANNING_OFFICE_TOOLS, TaskThreadRecords
- `thread-message-images.ts`: ThreadMessageImages
- Tests: bug-task-proposals.test.ts, fire-alarm-for-threads.test.ts, initiative-proposals.full.test.ts, initiative-thread-records.full.test.ts, mentioned-work-records.full.test.ts, office-limit-proposals.full.test.ts, task-thread-records.full.test.ts, task-thread-records.test.ts, thread-message-images.test.ts

### adapters/filesystem/

- `filesystem-attachment-files.ts`: FilesystemAttachmentFiles
- `worktree-files.ts`: readWorktreeFile, FilesystemWorktreeFiles
- Tests: filesystem-attachment-files.full.test.ts

### adapters/http/

- `archive-period.controller.ts`: ArchivePeriodController
- `attachments.controller.ts`: ATTACHMENT_UPLOAD_ROUTES, AttachmentsController
- `auto-mode.controller.ts`: AutoModeController
- `branch-deletions.controller.ts`: BranchDeletionsController
- `check-yourself.controller.ts`: CheckYourselfController
- `day-summary-response.ts`: toDaySummaryResponse
- `days.controller.ts`: DaysController
- `files-space-link-responses.ts`: toFilesSpaceLinkStateResponse
- `fire-alarm.controller.ts`: FireAlarmController
- `git-state-operation-response.ts`: toGitStateOperationResponse
- `git-state.controller.ts`: GitStateController
- `ideas.controller.ts`: IdeasController
- `initiative-response.ts`: initiativeResponse, readyTasksStartedResponse, initiativePauseResponse
- `initiatives.controller.ts`: InitiativesController
- `off-board-task-responses.ts`: toOffBoardTaskResponse, toProjectOffBoardTasksResponse, toOffBoardTaskStartResponse
- `off-board-tasks.controller.ts`: OffBoardTasksController
- `office-limits.controller.ts`: OfficeLimitsController
- `onboardings.controller.ts`: OnboardingsController
- `person-tasks.controller.ts`: PersonTasksController
- `publish-a-branch.controller.ts`: PublishABranchController, toChoicesResponse
- `queue.controller.ts`: QueueController
- `roadmap-responses.ts`: toRoadmapListResponse, toRoadmapSummaryResponse, toRoadmapResponse
- `roadmaps.controller.ts`: RoadmapsController
- `saved-drop-reasons.controller.ts`: SavedDropReasonsController
- `saved-views.controller.ts`: SavedViewsController
- `search.controller.ts`: SearchController
- `searched-query.ts`: searchedQuery
- `signed-in-author.ts`: authorOf
- `task-responses.ts`: TaskResponses
- `tasks.controller.ts`: TasksController
- `test-targets-set-ups.controller.ts`: TestTargetsSetUpsController
- `usage-estimates.controller.ts`: UsageEstimatesController
- `usage-settings.controller.ts`: UsageSettingsController
- `wait-responses.ts`: toWaitResponse, toWaitsResponse
- `waits.controller.ts`: WaitsController
- `work-office-actions.controller.ts`: WorkOfficeActionsController
- `work-refusals.filter.ts`: WorkRefusalsFilter
- `work-responses.ts`: toIdeaResponse, toReadinessResponse, toInitiativeResponse, toArchivedInitiativesPageResponse, TaskInitiativeSettings, toTaskResponse, toTaskSummaryResponse, toPullRequestEndedByResponse, toAttachmentResponse, toSearchResultsResponse, toOwnerResponse, toSavedDropReasonResponse, toSavedViewResponse, toMovedInQueueResponse, toQueueResponse, toUsageEstimateResponse, toUsageSettingsResponse, toCheckYourselfListResponse, toUsageTodayResponse, toHistoryResponse, toFireAlarmResponse
- `work-settings-office-actions.controller.ts`: WorkSettingsOfficeActionsController
- Tests: attachments.controller.full.test.ts, attachments.controller.test.ts, auto-starts.full.test.ts, check-yourself.controller.full.test.ts, check-yourself.controller.test.ts, codex-usage.controller.test.ts, days.controller.test.ts, files-space-attachments.controller.full.test.ts, files-space-attachments.controller.test.ts, git-state.controller.test.ts, ideas.controller.full.test.ts, ideas.controller.test.ts, initiatives.controller.full.test.ts, initiatives.controller.test.ts, office-limits.controller.test.ts, person-tasks.controller.test.ts, records-name-the-user.test.ts, roadmaps.controller.test.ts, saved-drop-reasons.controller.test.ts, saved-views.controller.full.test.ts, saved-views.controller.test.ts, search.controller.full.test.ts, search.controller.test.ts, searched-query.test.ts, target-branch.controller.test.ts, task-kinds.controller.test.ts, task-walks.full.test.ts, task-walks.test.ts, task-ways-back.controller.test.ts, tasks.controller.full.test.ts, tasks.controller.test.ts, test-targets-set-ups.controller.test.ts, tool-creations.test.ts, usage-settings.controller.full.test.ts, usage-settings.controller.test.ts, usage-window-pause.controller.test.ts, work-engine.controller.test.ts

### adapters/office-actions/

- `task-git-state-office-actions.ts`: TaskGitStateOfficeActions
- `work-action-handler.ts`: WorkCallFrom, WorkActionHandler, AnyWorkActionHandler, handler
- `work-office-actions.ts`: WorkOfficeActions
- `work-settings-office-actions.ts`: WorkSettingsOfficeActions
- `work-subject-snapshots.ts`: WorkSubjectSnapshots
- Tests: moving-work-office-actions.test.ts, task-git-state-office-actions.test.ts, work-office-actions.test.ts, work-settings-office-actions.test.ts

### adapters/office-tools/

- `attachment-office-tools.ts`: ATTACH_FILE, AttachmentOfficeTools, attachedWords, attachedCopyWords, filesSpaceLinkingWords
- `ci-failure-office-tools.ts`: REPORT_CI_FAILURE_NOT_THE_CODES, CiFailureOfficeTools
- `git-state-office-tools.ts`: READ_GIT_STATE, GitStateToolInput, gitStateSubjectOf, GitStateOfficeTools
- `git-state-words.ts`: taskGitStateWords, initiativeGitStateWords, projectGitStateWords
- `onboarding-office-tools.ts`: OnboardingOfficeTools
- `planning-office-tools.ts`: START_PLANNING, WRITE_PLAN, WRITE_DEFINITION_OF_DONE, PROPOSE_PIPELINE, WRITE_TAGS, MARK_PLANNED, WRITE_KIND, WRITE_BUG_DETAILS, PlanningOfficeTools
- `shaping-office-tools.ts`: READ_INITIATIVE, ShapingOfficeTools
- `work-office-tools.ts`: LIST_TASKS, READ_TASK, LIST_IDEAS, READ_IDEA, LIST_ROADMAPS, READ_ROADMAP, READ_ATTACHMENT, CREATE_TASK, CREATE_INITIATIVE, ATTACHMENT_ANSWER_BUDGET, FOLDER_LINK_LISTING, WorkOfficeTools
- `work-tool-answers.ts`: OfficeToolResult, WorkToolRefused, answered, refusalOf, personInSession
- Tests: attachment-office-tools.full.test.ts, attachment-office-tools.test.ts, choose-pipeline.test.ts, ci-failure-office-tools.test.ts, files-space-link-office-tools.full.test.ts, git-state-office-tools.test.ts, onboarding-office-tools.full.test.ts, planning-office-tools.full.test.ts, shaping-office-tools.full.test.ts, work-office-tools.full.test.ts

### adapters/pdf/

- `pdf.fixtures.ts`: aPdf
- `unpdf-pdf-pages.ts`: UnpdfPdfPages

### adapters/people/

- `avatar-source-from-work.ts`: AvatarSourceFromWork
- `memory-task-title-source.ts`: MemoryTaskTitleSourceFromWork
- `work-engine-levels.ts`: WorkEngineLevels

### adapters/postgres/

- `author-rows.ts`: authorOf, creatorOf, toCreatorRow
- `board-order.ts`: BoardOrderColumns, boardOrderOf
- `files-space-links.schema.ts`: filesSpaceLinks, workFilesSpaceMentions, filesSpaceChanges
- `fire-alarm.schema.ts`: fireAlarm
- `id-prefix.ts`: idStartingWith
- `postgres-attachment-repository.ts`: PostgresAttachmentRepository
- `postgres-check-yourself-repository.ts`: PostgresCheckYourselfRepository
- `postgres-day-records.ts`: PostgresDayRecords
- `postgres-files-space-link-repository.ts`: PostgresFilesSpaceLinkRepository, moveIdeaLinksIn
- `postgres-files-space-work-changes.ts`: PostgresFilesSpaceWorkChanges
- `postgres-fire-alarm-repository.ts`: PostgresFireAlarmRepository, heldFireAlarm
- `postgres-idea-repository.ts`: PostgresIdeaRepository
- `postgres-initiative-repository.ts`: PostgresInitiativeRepository
- `postgres-queue-repository.fixtures.ts`: OwnProjectsQueueRepository, ownProjectsQueue
- `postgres-queue-repository.ts`: PostgresQueueRepository
- `postgres-record-edits.ts`: PostgresRecordEdits
- `postgres-roadmap-repository.ts`: PostgresRoadmapRepository
- `postgres-saved-drop-reason-repository.ts`: PostgresSavedDropReasonRepository
- `postgres-saved-view-repository.ts`: PostgresSavedViewRepository
- `postgres-task-repository.ts`: PostgresTaskRepository
- `postgres-wait-repository.ts`: PostgresWaitRepository
- `postgres-work-files-space-mentions.ts`: PostgresWorkFilesSpaceMentions
- `postgres-work-repositories.fixtures.ts`: WorkRepositories, startWorkRepositories, aProjectId, workRecords
- `postgres-work-search.ts`: initiativeVector, PostgresWorkSearch
- `postgres-work-settings.ts`: PostgresWorkSettings
- `queue.schema.ts`: queue, queueStays
- `roadmap-rows.ts`: heldRoadmapRow, itemsOf, everyItem, itemOf, holderOf, insertItem, deleteItem, shapeRoadmapItem, itemChangesOf, toRoadmapRow, toRoadmap
- `roadmaps.schema.ts`: roadmaps, roadmapItems, roadmapItemChanges
- `saved-drop-reasons.schema.ts`: savedDropReasons
- `saved-views.schema.ts`: savedViews
- `search-vector.ts`: searchVectorOf, TaskSearchColumns, taskSearchVector, matching, bestFirst
- `wait-rows.ts`: WaitReader, everyWait, waitsTouching, waitRecords, waitsHeld, refuseCyclesAcrossInitiatives, changeEveryDependencyCheckingWaits, tasksAsSaved, insertWait, deleteWait, shapeWaits, holdingWaitsOf, waitChangesOf
- `waits.schema.ts`: waits, waitChanges
- `work-earlier-records.ts`: WorkEarlierRecords
- `work-rows.ts`: Transaction, IdeaRow, InitiativeRow, InitiativeRowWithThreads, initiativeColumns, savePlanningThreads, TaskRow, AttachmentRow, canBeRowId, isAnyUuid, holdManualOrder, holdShortNames, holdStarts, holdDependencies, everyTaskHoldingDependencies, changeDependenciesHeld, changeEveryDependencyHeld, heldTask, saveTask, insertTask, keepStateChange, keepEdits, keepAutoModeChanges, autoModeChangesOf, keepAttachmentRemovals, attachmentRemovalsOf, editsOf, stateChangesOf, toStarterRow, starterOf, takenOrders, toIdeaRow, toIdea, toInitiativeRow, toInitiative, toTaskRow, WrittenTaskRow, WrittenInitiativeRow, taskRowUpdate, rowStateOf, taskStateOf, inTaskStates, initiativeRowUpdate, toTask, TaskSummaryRow, TASK_SUMMARY_COLUMNS, toTaskSummary, ownerColumns, toAttachmentRow, toAttachment
- `work-settings.schema.ts`: workSettings, engineCaps
- `work-text-mentions.ts`: keepTaskMentions, keepNewTaskMentions, keepIdeaMentions, keepNewIdeaMentions, keepInitiativeMentions, keepNewInitiativeMentions, keepTextMentions, mentionRow
- `work.schema.ts`: AuthorRow, CreatorRow, StarterRow, StateChangeCauseRow, ProjectMoveRow, PullRequestEndRow, UsageEstimateAtStartRow, BranchDeletionRow, ideas, InitiativePipelineRow, InitiativeBranchRow, initiatives, initiativePlanningThreads, tasks, checkYourselfStatements, taskStateChanges, recordEdits, laterRecordEdits, attachmentRemovals, autoModeChanges, autoModeActions, attachments, attachmentTexts
- Tests: auto-mode-actions-migration.test.ts, auto-mode-switches-migration.test.ts, initiative-pipeline-per-project-migration.test.ts, initiative-planning-threads-migration.test.ts, initiative-planning-threads-table-migration.test.ts, initiative-planning-with-user-migration.test.ts, paused-by-migration.test.ts, postgres-roadmap-repository.test.ts, postgres-task-repository.full.test.ts, postgres-task-repository.test.ts, postgres-wait-repository.full.test.ts, postgres-wait-repository.test.ts, postgres-work-repositories.full.test.ts, postgres-work-repositories.test.ts, publish-a-branch-tasks-migration.test.ts, roadmaps-migration.test.ts, task-kinds-migration.test.ts, waits-migration.test.ts, work-earlier-records.test.ts

### adapters/projects/

- `issue-write-back-forwarding.ts`: IssueWriteBackForwarding
- `projects-ci-failure-task-registration.ts`: ProjectsCiFailureTaskRegistration
- `projects-issue-task-registration.ts`: ProjectsIssueTaskRegistration
- `projects-task-base-registration.ts`: ProjectsTaskBaseRegistration
- `projects-test-targets-set-up-task-registration.ts`: ProjectsTestTargetsSetUpTaskRegistration
- Tests: projects-task-base-registration.test.ts

### adapters/prompt-templates/

- `work-prompt-templates-registration.ts`: WorkPromptTemplates
- Tests: work-prompt-templates-registration.test.ts, work-prompt-templates-saved.test.ts

### adapters/websocket/

- `work-web-events.ts`: WorkWebEvents

### adapters/zip/

- `yauzl-zip-files.ts`: YauzlZipFiles
- `zip.fixtures.ts`: aZip

### application/

- `attachment-contents.ts`: AttachmentFileFound, AttachmentContentsOfWork
- `attachment-readings.ts`: RecordWithAttachments, ReadAttachment, AttachmentReadings
- `attachment-service.ts`: UploadedFile, WorktreeUpload, WorktreeAttaching, OpenedFile, Picture, ZipEntryRead, AttachmentService
- `auto-acceptance.ts`: AutoAcceptance
- `auto-modes.ts`: AutoModes
- `auto-starts.ts`: AutoStarts
- `branch-cleanup.ts`: BRANCH_CLEANUP, BRANCH_CLEANUP_EVERY_MS, KnownBranch, BranchCleanup
- `branch-publications.ts`: BranchPublicationAsked, BranchPublishing, PublishingStage, PublishingPipeline, BranchPublicationOffer, BranchPublications
- `check-yourself-service.ts`: CheckYourselfService
- `ci-failure-task-openings.ts`: CI_LOG_FILE_NAME, CiFailureTaskOpening, CiFailureTaskOpenings
- `conflict-resolutions.ts`: ConflictResolution, ConflictResolutions
- `daily-caps.ts`: EngineDayUse, UsageToday, DailyCaps
- `day-summary.ts`: DaySummary, DaySummaries
- `dependency-events.ts`: publishDependencyChanges
- `done-task-estimates.ts`: DoneTaskEstimates
- `dropped-initiative-tasks.ts`: ITS_INITIATIVE_WAS_DROPPED, DroppedInitiativeTasks
- `dropped-task-decisions.ts`: DroppedTaskDecisions
- `duty-holders.ts`: withDutiesHeld
- `engine-override-choice.ts`: engineOverrideProblems, taskPeopleProblems
- `engine-uses.ts`: DailyCapUse, EngineUse, EngineUses
- `file-judgements.ts`: FileJudgement, FileJudgements
- `files-space-entries-found.ts`: FilesSpaceEntriesFound
- `files-space-entries.fixtures.ts`: FilesSpaceEntriesForTests
- `files-space-entries.ts`: FilesSpaceEntries
- `files-space-link-service.ts`: FilesSpaceLinking, FilesSpaceLinkService
- `files-space-work-changes.ts`: FilesSpaceWorkChanges
- `fire-alarm-service.ts`: FireAlarmService, AllClearChoices
- `free-desks.ts`: DeskTaker, FreeDesks
- `git-state-reading.ts`: StageRunNow, GitStateTask, GitStateProject, TaskGitState, InitiativeTaskGitState, InitiativeProjectGitState, InitiativeGitState, ProjectWorktreeGitState, ProjectGitState, GitStateReading
- `handover-note-mentions.ts`: HandoverNoteMentions
- `held-branches.ts`: HeldBranches
- `idea-records.ts`: IdeaRecords
- `idea-service.ts`: IdeaService
- `initiative-archiving.ts`: INITIATIVE_ARCHIVING, InitiativeArchiving
- `initiative-branching.ts`: InitiativeBranching
- `initiative-membership.ts`: InitiativeMembership
- `initiative-pause.ts`: InitiativePauseOutcome, InitiativePause
- `initiative-planning.ts`: InitiativePlanning
- `initiative-service.ts`: PipelinesBlockChoice, InitiativeOnPipeline, ShapingThreadOpening, InitiativeService
- `initiative-start.ts`: QueuedInRun, RefusedInRun, ReadyTasksStarted, InitiativeStart
- `initiative-task-locks.ts`: holdingTheInitiativesTasks
- `off-board-task-reader.ts`: OffBoardTaskReader
- `off-board-tasks.ts`: OffBoardTasks
- `office-limits.ts`: OfficeLimits
- `onboarding-service.ts`: OnboardingService
- `own-cap-holds.ts`: OwnCapWeighing, OwnCapHolds
- `park-service.ts`: ParkService
- `person-tasks.ts`: PersonTask, PersonTaskPage, PersonTasksRequest, PersonTasks
- `pipeline-choice.ts`: pipelineChoiceIn
- `planning-after-restart.ts`: PlanningAfterRestart
- `planning-service.ts`: PlanningThread, MarkedPlanned, PlanningService
- `pull-request-outcomes.ts`: PullRequestOutcomes
- `queue-service.ts`: TaskTiedInQueue, MovedInQueue, QueueService
- `removed-engine-caps.ts`: RemovedEngineCaps
- `roadmap-service.ts`: RoadmapService, RoadmapRead
- `routine-cap-parks.ts`: RoutineCapParks
- `routine-task-standings.ts`: RoutineTaskStandings
- `routine-tasks.ts`: RoutineTaskOpened, RoutineTasks
- `run-environment-set-ups.ts`: RunEnvironmentSetUps
- `saved-drop-reason-service.ts`: SavedDropReasonService
- `saved-view-service.ts`: SavedViewService
- `search-service.ts`: Found, InOtherProjects, SearchResults, SearchService
- `stage-screenshots.ts`: ScreenshotsAttaching, StageScreenshots
- `start-conditions.ts`: StartConditionsReader
- `start-service.ts`: StartCheck, StartChoices, StartService
- `starts-since-reading.ts`: StartsSinceReading
- `target-branches.ts`: TargetBranchChoices, TargetBranches
- `task-archiving.ts`: TASK_ARCHIVING, TaskArchiving
- `task-connected-devices.ts`: TaskConnectedDevice, TaskConnectedDevicesLister, connectedDeviceLine, TaskConnectedDevices
- `task-engine-checks.ts`: TaskEngineCheck, TaskEngineChecks, pipelineChoiceProblems, TaskEngineChange, TaskEngineLevels, TaskEngineMove
- `task-git-state.ts`: ReleaseWorktreeAsk, DiscardTaskChangesAsk, TaskGitStateChange, KEPT_ON_PURPOSE, QUEUED_REFUSAL, TURN_RUNNING_REFUSAL, gitStateAuthorOf, TaskGitState
- `task-locks.ts`: TaskLocks
- `task-parks.ts`: TaskParkRefusals, TaskParks
- `task-records.ts`: TaskRecord, TaskRecords
- `task-service.ts`: TaskDependencyLinks, TaskService
- `task-stage-edits.ts`: TaskStageEditLookup, TaskStageEdits
- `task-start-overs.ts`: StartingOverUser, StartedOverWork, StartOverWork, TaskStartOvers
- `task-timeline-times.ts`: TaskTimelineRecord, TaskTimelineTimes
- `task-ways-back.ts`: TaskWaysBackAnswer, TaskWaysBack
- `task-worktree-releases.ts`: WorktreeReleaseRequest, ReleasedWorktree, WorktreeReleaseRefused, WorktreeReleaseWork, TaskWorktreeReleases
- `test-targets-set-ups.ts`: TestTargetsSetUps
- `thread-work-places.ts`: ThreadWork, ThreadWorkLinkedEntry, ThreadWorkPlacesOfWork, ThreadWorkPlaces, ThreadWorktree, ThreadWorktrees
- `tool-start-holds.ts`: ToolStartHoldLookup, ToolStartHolds
- `usage-estimates.ts`: TaskUsageEstimate, TaskEstimator, UsageEstimates, TaskCascade
- `usage-window-resumes.ts`: UsageWindowResumes
- `wait-service.ts`: WaitService
- `work-engine-level-moves.ts`: WorkEngineLevelMoves
- `work-linked-from.ts`: WorkPlaceRef, WorkLinkPlace, WorkLinkedFrom
- Tests: attachment-readings.test.ts, branch-cleanup.test.ts, branch-publications.test.ts, ci-failure-task-openings.test.ts, conflict-resolutions.test.ts, dropped-task-decisions.test.ts, experiment-room.test.ts, file-judgements.test.ts, files-space-link-service.full.test.ts, files-space-work.full.test.ts, fire-alarm-test-project-check.test.ts, initiative-archiving.full.test.ts, initiative-pipeline-test-project-check.test.ts, initiative-planning.test.ts, initiative-service.test.ts, off-board-tasks.test.ts, park-service.test.ts, planning-after-restart.test.ts, planning-test-project-check.test.ts, publishing-tasks.test.ts, pull-request-outcomes.full.test.ts, pull-request-outcomes.test.ts, removed-engine-caps.full.test.ts, routine-tasks.test.ts, run-environment-set-ups.full.test.ts, search-service.test.ts, shaping-with-the-cto.full.test.ts, stage-screenshots.test.ts, starts-since-reading.full.test.ts, target-branches.test.ts, task-archiving.full.test.ts, task-connected-devices.test.ts, task-git-state.test.ts, task-records.full.test.ts, task-service.test.ts, task-ways-back.test.ts, test-project-check.test.ts, thread-work-places.test.ts, usage-estimate-at-start.test.ts

### domain/

- `asking.ts`: askingInstructions, AskingRecord, askingBrief
- `attachment-changes.ts`: AttachmentChange, Adding, addLink, addFile, attachmentToReplace, replaceFile, moveAttachment, removeAttachments
- `attachment-events.ts`: AttachmentAdded, AttachmentReplaced, AttachmentMoved, AttachmentRemoved, FilesSpaceLinkAdded
- `attachment-not-found.ts`: AttachmentNotFound
- `attachment-refused.ts`: AttachmentRefused
- `attachment.ts`: AttachmentOwner, Attachment, AttachmentKind, CopyOrigin, NewFile, NewLink, ATTACHMENT_SIZE_LIMIT, SCREENSHOT_SIZE_LIMIT, mediaTypeOf, storedFileKind, isText, isTextFile, isPdf, isRecording, StoredFileAttachment, isZip, FileReading, fileReadingOf, ZipEntry, ZipEntryReading, zipEntryReadingOf, HOW_TO_READ_ATTACHMENTS, attachmentLines, attachmentKindWords, trimmedNewLink, newLinkProblems, newFileProblems
- `author.ts`: UserRef, Author, ToolRef, ToolCreator, Creator, userBehind, byTheUser, byThePerson, authorWords, creatorWords, ArchivedBy, BY_THE_DAILY_RUN, archivedByWords
- `auto-mode-decisions.ts`: autoModeDecisionValues
- `auto-mode.ts`: AutoModeSource, TaskAutoMode, taskAutoMode, autoModeWords, changeTaskAutoMode, changeInitiativeAutoMode
- `branch-deletion.ts`: BranchDeletedBy, BY_DELETE_MERGED_BRANCHES, DeletedBranchCopy, BranchDeletionRecord, recordTaskBranchDeletion, recordInitiativeBranchDeletion, branchDeletionWords, taskBranchOf, taskIdOfBranch, shortNameOfBranch, initiativeBranchOfTask, taskBranchDeletionRefusal, initiativeBranchDeletionRefusal
- `branch-publication.ts`: PUBLISH_A_BRANCH_PIPELINE, BranchPublication, WRITE_A_COMMIT_MESSAGE, branchPublicationTitle, branchPublicationDescription, branchPublicationPlan, branchPublicationDefinitionOfDone, createBranchPublicationTask, isOpenBranchPublication, stagesTheTaskRuns, TaskOnABranch, sourceRefusalsOfWork, publishingTheBranchOf
- `bug-task.ts`: newBugTask
- `cap-waits.ts`: PROMPT_CACHE_HOUR, WindowReading, AccountWindowsReading, UsedUpWindowReading, UsedUpAtStart, WindowsAtStart, DayUse, NO_DAY_USE, DailyCapsAtStart, OwnCapAtStart, RoutineCapAtStart, UsageAtStart, ExceededCap, CapWaits, NO_CAP_WAITS, capWaits, startWaitsForUsage, usedUpWindows, exceededCaps, exceededWindowCaps, exceededDailyCaps, exceededRoutineCaps, pastRoutineCap, WeighedCap, weighedCaps, OwnCapPercentages, ownCapAtStart, withStarted, windowsWithStarted, dailyWithStarted, dayUseOf, plusDayUse, leftOfEstimate, nextMidnight, nextCapRelease, resetWords, shortResetWords
- `check-yourself.ts`: CheckYourselfReason, LeftToCheck, CheckYourselfStatement, CheckYourselfPlace, notOnTheListWords, bugTaskAlreadyOpenedWords, bugTaskFromStatement, checkYourselfLines
- `conflict-resolution.ts`: RESOLVE_CONFLICTS_PIPELINE, ConflictingPullRequest, conflictResolutionTitle, conflictResolutionDescription, conflictResolutionPlan, conflictResolutionDefinitionOfDone, createConflictResolutionTask, isOpenConflictResolution
- `day-summary.ts`: DayInitiative, DayTaskDone, DayPullRequestMerged, DayFailedOrDropped, DayIdea, DayTaskStarted, DayFacts, DayGroups, taskDoneOf, groupDay
- `done-task-estimate.ts`: DoneTaskEstimate
- `drop-reason.ts`: DropReason, DropReasonKind, MAX_DROP_REASON_TEXT, keptDropReason, dropReasonProblems
- `duties.ts`: SHAPES_INITIATIVES, PLANS, NOBODY_SHAPES_INITIATIVES, NOBODY_PLANS
- `files-space-links.ts`: MentioningRecordKind, ChangedWorkKind, FilesSpaceWorkChange, FilesSpaceAddress, LinkedEntry, FilesSpaceLinkState, linkName, FilesSpaceChangeNotice
- `files-space-mentions.ts`: MentioningText, WorkMention, filesSpaceMentionsIn, mentionChanges, handoverNoteMentions, authorOfCause
- `files-space-work-changes.ts`: ChangedWork, KeptFilesSpaceChanges, ChangesEntryChoice, changesEntryFor, withChange, filesSpaceChangesWords, LISTED_CHANGES, filesSpaceChangeLines, filesSpaceChangeLine
- `files-to-change.ts`: normalizedFilesToChange, filesToChangeProblems, covers
- `fire-alarm-events.ts`: AlarmSounded, AllClearGiven
- `fire-alarm-refused.ts`: FireAlarmRefused
- `fire-alarm.ts`: FIRE_ALARM_WAYS, FireAlarmWay, FireAlarm, FIRE_ALARM_OFF, FIRE_ALARM_ON, FIRE_ALARM_STRICTER_ONLY, hardStopAt, isStricter, stopsEveryWalk, holdsAtStageBoundary, FireAlarmSounding, soundingOf, holdsResume
- `git-state-operation-words.fixtures.ts`: aNamedGitStateOperation
- `git-state-operation-words.ts`: TaskGitStateOperation, taskGitStateOperationsOf, gitStateOperationWords
- `idea-changes.ts`: IdeaChange, captureIdea, editIdea, Shaping, IdeaTaskShaping, shapeIdeaIntoTask, ShapingIntoInitiative, shapeIdeaIntoInitiative, dropIdea, restoreIdea, attachingToIdeaProblems
- `idea-events.ts`: IdeaCaptured, IdeaEdited, IdeaShaped, IdeaShapedIntoInitiative, IdeaDropped, IdeaRestored
- `idea-not-found.ts`: IdeaNotFound
- `idea-placed.ts`: IdeaCapture, IdeaPlacement, PlacementHeld, PlacedIdea, captureIdeaPlaced
- `idea-refused.ts`: IdeaRefused
- `idea.ts`: IdeaState, Idea, NewIdea, IdeaEdit, trimmedNewIdea, newIdeaProblems
- `initiative-archive.ts`: ARCHIVE_PAGE_SIZE, ArchiveStateFilter, ArchiveSearch, ArchivedInitiative, ArchivePage, isInitiativeArchived, isEndedOnTheBoard, archiveInitiative, restoreInitiative, initiativeArchivePeriodStart, archiveInitiativeIfDue
- `initiative-changes.ts`: InitiativeChange, InitiativeTasksChange, ConfirmBranching, NewInitiative, createInitiative, confirmInitiative, taskHasStarted, backToShapingProblems, backToShaping, projectsWithPipeline, chooseInitiativePipeline, setInitiativePipelines, writeShortName, addBranch, dropInitiative, dropLeftOpenTasks, finishInitiative, InitiativeSettling, settleInitiative, InitiativeTaskAdded, blockingItsPublishingTask, addTaskToInitiative, InitiativeChangeRoute, changeRouteOf, writeOutcome, requireShaperTaskAllowed, addDependencyOfItsTask, removeDependencyOfItsTask, changeTitleOfItsTask, changeDescriptionOfItsTask, tasksByInitiative
- `initiative-edit.ts`: InitiativeEdit, newTaskOf, sameTitleWords, sameDescriptionWords, initiativeEditProblems, PipelineEditNames
- `initiative-events.ts`: InitiativeCreated, InitiativeStateChanged, InitiativeBranchDeleted, InitiativeArchived, InitiativeRestored, InitiativeOutcomeWritten, InitiativePipelineChosen, InitiativePipelinesSet, InitiativeEngineOverrideSet, InitiativeAutoModeSet, InitiativeShortNameWritten, InitiativeBranchMade, InitiativePaused, InitiativeResumed, InitiativePlanningStarted
- `initiative-membership.ts`: InitiativeMembershipChange, MembershipGrounds, addToInitiative, takeOutOfInitiative
- `initiative-not-found.ts`: InitiativeNotFound
- `initiative-not-shaping.ts`: InitiativeNotShaping
- `initiative-pause.ts`: INITIATIVE_PAUSED, isInitiativePaused, pauseInitiative, resumeInitiative
- `initiative-pipeline.ts`: initiativePipelineChangeProblems, startedPublishingTask
- `initiative-planning.ts`: INITIATIVE_PLANNING_THREAD_TITLE, initiativePlanningAfterRestartOpening, initiativePlanningOpening, initiativePlanningInstructions, initiativePlanningProblems, stillPlanningWords, InitiativePlanningStart, startInitiativePlanning, startPlanningInInitiative, inBacklogWords, RewritingThread, rewritingProblems, rewriteInInitiative, unplannedBlockers, InitiativePlanningProject, OpenTaskDecision, InitiativePlanningRecord, initiativePlanningBrief
- `initiative-refused.ts`: InitiativeRefused
- `initiative-section.ts`: LONG_PLAN_CHARACTERS, initiativeSection
- `initiative-start.ts`: readyTasksToStart
- `initiative-task-counts.ts`: InitiativeTaskCount, InitiativeTaskId, InitiativePublishingTask, taskCountsByInitiative
- `initiative.ts`: INITIATIVE_STATES, InitiativeState, Initiative, InitiativePlanningThread, latestPlanningThread, planningThreadOf, InitiativeBranch, InitiativePipeline, pipelineIn, hasAnyPipeline, isPipelineFixed, initiativeProjectIds
- `linked-records.ts`: TaskLinks, linkedRecordsSection, linkedRecordLines, linkedTaskWords, linkedIdeaWords, whereOf, linkedInitiativeWords
- `listed-attachments.ts`: ListedFilesSpaceLink, ListedAttachment, linkedName, listedLink, mergedAttachments, filesSpaceLinkWords, notThereWords, uniqueAddresses, sameAddress
- `manual-order.ts`: boardOrder, orderAfter, Neighbours, placementBetween, compareOrders
- `off-board-task.ts`: OFF_BOARD_TASK_KINDS, OffBoardTaskKind, isOffBoardTask, isOpenOffBoardTask, OffBoardTaskStatus, OffBoardTask, ProjectOffBoardTasks, OffBoardTaskStart, OffBoardStageRun, OffBoardTaskParts, offBoardTaskOf, dropReasonWords, projectOffBoardTasksOf, newestMadeFirst
- `office-limit-events.ts`: OfficeWideLimitChanged, ArchivePeriodChanged, UsageSettingsChanged
- `onboarding.ts`: ONBOARD_PIPELINE, ONBOARD_TASK_TITLE, onboardTaskPlan, ONBOARD_TASK_DEFINITION_OF_DONE, createOnboardTask, OnboardingState, ProjectOnboarding, projectOnboardingOf, latestOnboardingsOf
- `own-cap-hold.ts`: OwnCapHold, WordedCap, MEASURED, capHold
- `person-tasks.ts`: WORK_FILTERS, WorkFilter, WORK_FILTER_STATES, WAITS_ON_YOU_IN_ITS_STATE, PipelineWithStages, stagesWorkedBy, partIn, UNTITLED_THREAD
- `pipeline-commands.ts`: PipelineCommands, PipelineCommandsStage, TaskPipelineChoice, TaskPipelineProject, taskPipelineProblems, brokenPipelineWords, missingCommands, missingCommandsWords
- `planning-changes.ts`: writePlan, confirmPlan, writeDefinitionOfDone, confirmDefinitionOfDone, proposePipeline, confirmPipeline, markingPlannedProblems, markPlanned, acceptInAutoMode
- `planning.ts`: PLANNING_THREAD_TITLE, plansTheTask, isBeforeItsStart, planningInstructions, makeAPlanOpening, planningAfterRestartOpening, PlanningProject, ProjectCommandsInBrief, PlanningPipeline, NO_WORKTREE_YET, PlanningRecord, InitiativeBranchStart, planningBrief, kindValues, bugDetailsWords, worktreeValues, planValues, attachmentValues, defaultPipelineWords, ProjectPipelinesInBrief, pipelineGroups, pipelineLibraryLines, commandLines
- `project-filter.ts`: ProjectFilter, isInProjectFilter
- `publishing-task.ts`: PublishingProject, PublishingGrounds, PUBLISHING_TASK_NEVER_PLANNED, publishingTaskTitle, publishingModeWords, publishingTaskPlan, publishingTaskDefinitionOfDone, publishingTaskFiles, createPublishingTask, publishingCandidates, projectsToPublish, swapPublishingPipeline, lastPublishedBy, unfinishedPublishingTask, doneTasksIn
- `queue-events.ts`: TaskQueued, LeavingQueue, TaskLeftQueue, TaskNotStartedInAutoMode, TaskQueueReasonsChanged, QueueOrderChanged
- `queue-order.ts`: QueueOrder, QueuedBlockers, QueueTarget, QueueTie, TiedInQueue, QueueMove, blockersFirst, moveInOrder, moveUpInOrder, moveToTopOfOrder, sameOrder
- `queue.ts`: QueuedTask, QueueStayWait, QueueStay, withQueueWait, OverlapChoice, Starting, startOrQueue, behindWaits, queueOrder, Release, ToolStartHold, releaseQueue, QueueReordering, moveInQueue, moveUpInQueue, moveToTopOfQueue, putBlockersFirst
- `record-edits.ts`: EditedField, EditedRecordKind, EditedRecord, RecordEdit, taskEditedFields, ideaEditedFields, initiativeEditedFields, withEdits, withTaskEdits, withIdeaEdits, withInitiativeEdits, AttachmentRemoval, AutoModeChange, AutoModeDecision, AutoModeAction, AutoModeMerge, AutoModeActionDetails, HistoryEntry, FilesSpaceChangesEntry, historyOf, historyEntryWords, waitChangeWords, roadmapChangeWords, historyLines, taskHistoryLines
- `record-words.ts`: HandoverNote, AllStageResults, DecisionWaitingOnTheUser, TaskRecordParts, taskRecordText, InitiativeRecord, initiativeRecordText, initiativePipelineLines, outcomeWords, initiativeTaskLine, ShapedInto, ideaRecordText, recordWaitLines
- `rendered-text.ts`: renderedText, flagField
- `roadmap-changes.ts`: RoadmapChange, RoadmapItemMove, createRoadmap, changeRoadmap, archiveRoadmap, restoreRoadmap, NOT_A_ROADMAP_ITEM, addToRoadmap, takeOutOfRoadmap, RoadmapOnShaping, roadmapOnShaping
- `roadmap-events.ts`: RoadmapChanged
- `roadmap-view.ts`: RoadmapItemState, WaitStanding, RoadmapItemWait, RoadmapViewItem, RoadmapProgress, RoadmapView, RoadmapRead, roadmapView, itemState
- `roadmap-words.ts`: roadmapProgressWords, roadmapHeaderLines, roadmapListText, roadmapText
- `roadmap.ts`: ROADMAP_NAME_MAX_LENGTH, ROADMAP_GOAL_MAX_LENGTH, Roadmap, RoadmapItem, HeldRoadmap, RoadmapItemChangeKind, RoadmapItemChange, RoadmapFields, isRoadmapArchived, RoadmapRefused, RoadmapNotFound
- `routine-task-standing.ts`: PublishedByRoutine, RoutineStageRun, RoutineTaskStatus, RoutineTaskStanding, RoutineTaskParts, routineTaskStandingOf
- `routine-task.ts`: RoutineTaskOpening, createRoutineTask, byItsRoutine, parkForRoutineCap, hasResumeToQueue, resumeJoinedQueue, endQuietly, hasNeverMoved, dropNotStarted, archiveNotStarted, whyNotStarted
- `run-environment-set-up.ts`: SET_UP_RUN_ENVIRONMENT_PIPELINE, RUN_ENVIRONMENT_SET_UP_TITLE, runEnvironmentSetUpPlan, RUN_ENVIRONMENT_SET_UP_DEFINITION_OF_DONE, createRunEnvironmentSetUpTask, isOpenRunEnvironmentSetUp
- `saved-drop-reason-events.ts`: SavedDropReasonAdded, SavedDropReasonRenamed, SavedDropReasonRemoved, SavedDropReasonUsed
- `saved-drop-reason-not-found.ts`: SavedDropReasonNotFound
- `saved-drop-reason-refused.ts`: SavedDropReasonRefused
- `saved-drop-reason.ts`: SAVED_DROP_REASONS_MAX, DROP_REASON_WORDS_MAX, SavedDropReason, sameDropReasonWords, inOfferedOrder, addSavedDropReason, renameSavedDropReason
- `saved-view-events.ts`: SavedViewSaved, SavedViewRemoved
- `saved-view-not-found.ts`: SavedViewNotFound
- `saved-view-refused.ts`: SavedViewRefused
- `saved-view.ts`: SAVED_VIEW_NAME_LENGTH, BoardFilters, SavedView, NewSavedView, keptBoardFilters, newSavedViewProblems, saveView
- `search.ts`: MAX_SEARCH_WORDS, SEARCH_RESULT_LIMIT, SEARCHED_TEXT_LIMIT, searchWords, idPrefixOf, TaskMatch, taskMatchOf, searchedText
- `shaping.ts`: SHAPING_THREAD_TITLE, shapingInstructions, shapingOpeningOf, ShapingProject, IdeaProject, shapingBrief
- `short-name.ts`: SHORT_NAME_MAX_LENGTH, initiativeBranchOf, derivedShortName, shortNameProblems
- `stand-ins-at-start.fixtures.ts`: WORK_AND_PERSONAL, fiveHourAt, estimateOn, LAB, onWorkWithPersonal, onWorkWithStandIns
- `stand-ins-at-start.ts`: EngineStandIn, StandInEngineAtStart, StandInsAtStart, EngineForcedBy, NO_STAND_INS, UsageOnStandIns, UsageCapsChoice, onStandIns, standInsWithStarted
- `start-past-limits.ts`: StartPastLimits, startPastLimits
- `start-past-usage-caps.ts`: EngineToRunOn, StartPastUsageCaps, startPastUsageCaps
- `state-change.ts`: AutoModeConfirmation, BranchReset, WayBackStep, UserWayBack, PersonAuthor, PersonWayBack, byWayBack, AutoModeStarter, BY_AUTO_MODE, RoutineStarter, Starter, StateChangeCause, BY_THE_PIPELINE, BY_THE_FIRE_ALARM, BY_THE_USAGE_WINDOW, userBehind, StateChange, stateChangeCauseWords, starterWords, routineStarterWords, wayBackWords, listWords
- `task-archive.ts`: DEFAULT_ARCHIVE_PERIOD, ArchivedTasksSearch, ArchivedTasksPage, isArchived, archiveTask, restoreTask, archiveCutoff, archivePeriodStart, archiveIfDue, isFinishedOnTheBoard
- `task-branch-base.ts`: TaskBranchBase, taskBranchBase, targetBranchGoneRefusal, initiativeBranchGoneRefusal, initiativeDecidesBranch
- `task-changes.ts`: TaskChange, withStateChange, NewTaskOrigin, NewTaskSetting, createTask, changeTaskState, PlanningThread, startPlanningTask, undoPlanningMove, moveBackToBacklog, moveToBacklogOnConfirm, moveToShapingOnBackToShaping, MarkReadyChoice, markTaskReady, changeStartedTaskState, completeTask, pauseTask, ParkedWait, parkProblems, parkTask, pauseTaskForAlarm, pauseTaskForUsageWindow, taskWentOnOnStandIn, resumeTaskAtReset, resumeTaskFreedByUsageWindow, stopTask, pauseTaskForInitiative, resumeTaskForInitiative, resumeTask, restartTask, wayBackTakenBy, StartingOver, startTaskOver, Reopening, reopenTask, AllClearChoice, giveTaskAllClear, dropTask, DropAnswer, dropTaskAsAnswered, startedTaskDropWords, changeKind, changeCausedBy, MAX_FOUND_IN_VERSION, changeFoundInVersion, changePriority, reorderTask, INITIATIVE_PAUSED_RESUME
- `task-ci-failure.ts`: TaskCiFailureRun, NotTheCodes, TaskCiFailure, taskCiFailureLines
- `task-commit-message.ts`: changeCommitMessage, publishCommitMessage, defaultCommitMessage, commitMessageOf
- `task-dependencies.ts`: DependencyChange, DependencyChanges, dependencyChanges, createdWaitingFor, newTaskBlockerProblems, blockPublishingTask, removeDependency, blockingTasks, blockedProblems
- `task-description.ts`: NO_DESCRIPTION, descriptionSection, descriptionValues, descriptionWords, refuseRewriteAfterTool, changeTitle, changeDescription
- `task-events.ts`: TaskCreated, TaskDiscarded, TaskStateChanged, TaskArchived, RoutineTaskNotStarted, TaskRestored, TaskPriorityChanged, TaskTitleChanged, TaskKindChanged, TaskTargetBranchChanged, TaskEngineOverrideSet, TaskAutoModeSet, TaskInitiativeAutoModeChanged, TaskInitiativeEngineOverrideChanged, TaskBugDetailsChanged, TaskDescriptionChanged, TaskCommitMessageChanged, TaskCheckYourselfChanged, TaskAutoModeMerged, TaskBranchDeleted, TaskPullRequestEnded, TaskPullRequestReopened, TaskTagsChanged, TaskReordered, TaskPlanProposed, TaskPlanSaved, TaskMovedToProject, TaskPlanConfirmed, TaskDefinitionOfDoneProposed, TaskDefinitionOfDoneSaved, TaskDefinitionOfDoneConfirmed, TaskPipelineProposed, TaskPipelineConfirmed, TaskMarkedPlanned, TaskAcceptedInAutoMode, TaskMarkedReadyAsItStands, TaskRewrittenInInitiative, PausedBy, UsageWindowRefusal, TaskPaused, TaskParked, TaskStopped, TaskHeldAtAllClear, TaskResumed, TaskWentOnOnStandIn, TaskDependencyAdded, TaskDependencyRemoved, TaskAddedToInitiative, TaskTakenOutOfInitiative, TaskStarted, TaskStartedOver, TaskReopened
- `task-kind-words.ts`: TASK_KIND_NAMES, TASK_KIND_PLURALS, COMMIT_TYPES
- `task-made-for.ts`: MadeTaskSetting, MadeTaskWords, createTaskMadeFor
- `task-move.ts`: MOVED_AS_IT_OPENED, MoveGrounds, moveProblems, moveTask
- `task-not-found.ts`: TaskNotFound
- `task-overlap.ts`: Overlap, overlapsOf, overlapWords
- `task-pull-request.ts`: PullRequestMergeMethod, PullRequestEndedBy, PullRequestEnd, recordPullRequestEnd, clearPullRequestEnd, pullRequestEndWords
- `task-refused.ts`: TaskRefused
- `task-start.ts`: StartingStage, DEFAULT_OFFICE_WIDE_LIMIT, LimitsChoice, TaskLimit, StartingPerson, StartingProject, InitiativeBranchProblem, StartConditions, BrokenPipelineAtStart, HeldAtStart, StartReasons, firstAgentStage, startReasons, reasonsBesideUsage, isStartable, startTask, usageOnStandIns, limitWaits, waitsForADesk
- `task-states.ts`: TASK_STATE_NAMES, CONFIRM_ITS_INITIATIVE, NOT_STARTED_STATES, STARTED_STATES, DESK_STATES, OPEN_STATES, ENDED_STATES, STATES_A_START_WEIGHS, stateChangeProblems, moveProblems, ReadinessLine, readinessLines, ReadinessParts, readinessLinesOf, STATES_MARKED_READY_FROM, CONDITIONS_KEPT_WHEN_CONFIRMING, openDecisionProblems, MADE_BY_THE_OFFICE_NOT_BACK_TO_BACKLOG, backToBacklogProblems, INITIATIVE_PAUSED_RESUME, ALARM_HOLDS_THE_TASK, PARKED_RESUME, ALARM_HOLDS_RESTART, USAGE_WINDOW_HOLDS_THE_TASK, LEFT_THE_WORKSTATION, WayBackHolds, publishingThisBranchWords, branchHoldProblems, restartProblems, PUBLISHING_TASK_NOT_STARTED_OVER, CONFLICT_RESOLUTION_NOT_STARTED_OVER, PUBLISH_BRANCH_NOT_STARTED_OVER, startOverProblems, ReopenTo, StartOverTo, ReopenGrounds, PUBLISHING_TASK_NOT_REOPENED, CONFLICT_RESOLUTION_NOT_REOPENED, PUBLISH_BRANCH_NOT_REOPENED, OFFICE_TASK_NOT_REOPENED, reopenProblems, WayBackOffer, WaysBack, WaysBackGrounds, waysBackOf
- `task-tags.ts`: MAX_TAGS, MAX_TAG_LENGTH, normalizedTags, tagsProblems, changeTags
- `task-target-branch.ts`: TargetBranchChoice, pickableBranches, targetBranchProblems, targetBranchOf, changeTargetBranch, restoreTargetBranch
- `task.ts`: TASK_STATES, TaskState, TASK_MADE_FOR, TaskMadeFor, TASK_HOLDERS, TaskHolder, isPublishingTask, TASK_KINDS, TaskKind, PRIORITIES, Priority, PublishBranchChoices, RoutineRunOfTask, Task, TaskTextField, TaskSummary, TryOfTask, ProjectMove, TaskWithPipeline, hasPipeline, NO_PIPELINE_YET, ProposedPipeline, NewTask, trimmedNewTask, newTaskProblems
- `test-targets-set-up.ts`: isOpenTestTargetsSetUp
- `title.ts`: TITLE_LENGTH, titleProblem
- `tool-changes.ts`: FieldChange, ToolTaskChange, ToolIdeaChange, ChangedSince, changeTaskByTool, dropTaskByTool, changeIdeaByTool, dropIdeaByTool
- `tool-written.ts`: TextEdits, NO_TEXT_EDITS, ToolWriter, toolOfWriter, toolThatWrote, toolBehindTask, toolWrittenNote, toolWrittenWords
- `usage-estimate.ts`: HISTORY_WINS_AT, USAGE_MEASURES, UsageMeasure, DEFAULT_USAGE_MEASURES, StageTokens, UsageWindowName, StageUsage, StageUsages, WindowRatios, EngineWindowRatios, PipelineStage, EstimatedStage, EngineWindows, EngineUsage, UsageEstimateBasis, UsageEstimate, tasksInHistory, historyUsage, plannerUsage, movedTo, mergedUsage, countedTokens
- `usage-settings.ts`: DEFAULT_WINDOW_CAP, WindowCaps, EngineCaps, UsageSettings, defaultEngineCaps, DEFAULT_USAGE_SETTINGS, measuresWith, EngineCapsChanges, engineCapsWithChanges, everyEngineCaps
- `wait-events.ts`: WaitAdded, WaitRemoved, WaitsChangedOnShaping
- `wait.ts`: Wait, reasonsOf, shortReasonsOf, heldByOtherWork, usageShortReasonsOf
- `waits-for.fixtures.ts`: AT, initiative, idea, wait, held, refusalOf
- `waits-for.ts`: WaitRecordKind, WaitRecordRef, WaitRecord, RecordWait, WaitChangeKind, WaitChange, WaitsHeld, WaitChanged, WaitRefused, NOT_A_WAIT_RECORD, addWait, removeWait, holds, RecordWaits, NO_RECORD_WAITS, waitsOfRecord, holdingWaits, ReadyRecord, readyRecords, initiativeWaitHolds, WaitsOnShaping, waitsOnShapingIntoInitiative, waitsOnShapingIntoTask, dependencyCycleProblems, refOf
- `who-asked.ts`: AskedMove, TaskWhoAsked, taskWhoAsked, taskWhoAskedSection, initiativePlanningOpenedBy
- `work-engine.ts`: TaskModelAndEffort, TaskPersonEngine, TaskEngineLevels, TaskEngineMove, TaskEngineChange, sameEngine, changeTaskEngine, changeInitiativeEngine, taskEngineMoves, inheritedEngineMoves, pipelineChoiceMoves, removedEngineChanges, TaskOnItsEngine, tasksOnTheirEngines, onTask, inInitiative, moveTaskEngine, moveInitiativeEngine, EngineNames, taskEngineLines, initiativeEngineLines
- `work-prompt-templates.fixtures.ts`: defaultWorkPrompts
- `work-prompt-templates.ts`: PLANNING_INSTRUCTIONS, SHAPING_INSTRUCTIONS, INITIATIVE_PLANNING_INSTRUCTIONS, ASKING_INSTRUCTIONS, SHAPING_OPENING, CREATED_INITIATIVE_SHAPING_OPENING, MAKE_A_PLAN_OPENING, PLANNING_AFTER_RESTART_OPENING, INITIATIVE_PLANNING_OPENING, INITIATIVE_PLANNING_AFTER_RESTART_OPENING, PLANNING_BRIEF, ASKING_BRIEF, SHAPING_BRIEF, INITIATIVE_PLANNING_BRIEF, TASK_WHO_ASKED, WORK_PROMPT_TEMPLATES
- `work-prompts.golden-cases.fixtures.ts`: goldenCaseOutputs
- `work-prompts.golden.ts`: GOLDEN_OUTPUTS
- `work.fixtures.ts`: ANN_LEE, BEN_ITO, anIdea, anInitiative, aPlanningThread, aTask, aPlannedTask, aLink, NO_USAGE_AT_START
- `written-parts.ts`: PlanWriting, WrittenPlanAndDefinitionOfDone, WrittenPlan, writtenParts, trimmedStatements, writtenPlanProblems, planProblems, definitionOfDoneProblems, confirmationWords, planWithFilesToChange
- Tests: asking.full.test.ts, attachment-changes.full.test.ts, auto-mode.test.ts, branch-deletion.test.ts, branch-publication.test.ts, cap-waits.full.test.ts, cap-waits.test.ts, check-yourself.full.test.ts, conflict-resolution.test.ts, day-summary.test.ts, files-space-mentions.test.ts, files-space-work-changes.test.ts, git-state-operation-words.full.test.ts, idea-changes.full.test.ts, idea-placed.test.ts, initiative-archive.full.test.ts, initiative-changes.full.test.ts, initiative-edit.full.test.ts, initiative-membership.test.ts, initiative-pause.test.ts, initiative-pipeline.test.ts, initiative-planning.test.ts, initiative-section.full.test.ts, initiative-start.test.ts, linked-records.test.ts, manual-order.full.test.ts, off-board-task.full.test.ts, onboarding.full.test.ts, person-tasks.test.ts, pipeline-commands.test.ts, planning-changes.full.test.ts, planning.full.test.ts, project-filter.full.test.ts, publishing-task.test.ts, queue-order.test.ts, queue-stay.test.ts, queue.full.test.ts, queue.test.ts, ready-records.test.ts, record-words.full.test.ts, roadmap-changes.test.ts, roadmap-view.test.ts, routine-task-standing.test.ts, routine-task.test.ts, run-environment-set-up.full.test.ts, saved-drop-reason.test.ts, search.full.test.ts, short-name.test.ts, stand-ins-at-start.test.ts, start-past-usage-caps.test.ts, state-change.full.test.ts, task-archive.full.test.ts, task-branch-base.test.ts, task-changes.full.test.ts, task-changes.test.ts, task-commit-message.test.ts, task-dependencies.full.test.ts, task-dependencies.test.ts, task-description.full.test.ts, task-kinds.full.test.ts, task-kinds.test.ts, task-move.full.test.ts, task-overlap.full.test.ts, task-pull-request.test.ts, task-start.full.test.ts, task-start.test.ts, task-states.full.test.ts, task-states.test.ts, task-tags.full.test.ts, task-target-branch.test.ts, task-ways-back.test.ts, test-targets-set-up.full.test.ts, tool-changes.test.ts, tool-written.test.ts, usage-estimate.full.test.ts, usage-settings.test.ts, usage-window-pause.test.ts, waits-for.full.test.ts, waits-for.test.ts, who-asked.test.ts, work-engine.test.ts, work-prompts.golden.test.ts

### ports/

- `account-window-ratios.ts`: AccountWindowRatios
- `account-windows.ts`: AccountWindows
- `attachment-files.ts`: ByteRange, FileReplacement, AttachmentFiles
- `attachment-repository.ts`: AttachmentRepository
- `check-yourself-repository.ts`: CheckYourselfRepository
- `day-outcomes.ts`: DayTokens, FailedTask, DayOutcomes
- `day-records.ts`: DayRange, DayRecordMoment, DayRecords
- `day-usage.ts`: ModelDayUsage, DayUsage
- `files-space-entries-found.ts`: FilesSpaceEntryFound, FilesSpaceEntriesFoundSource
- `files-space-entries.ts`: FilesSpaceFileCopy, FolderReading, FilesSpaceEntrySource
- `files-space-link-repository.ts`: FilesSpaceLinkOwner, FilesSpaceLinkRecord, FilesSpaceLinkRepository
- `files-space-work-change-repository.ts`: FilesSpaceWorkChangeRepository
- `fire-alarm-repository.ts`: FireAlarmRepository
- `idea-cards.ts`: IdeaCards
- `idea-repository.ts`: IdeaUpdate, ShapedIdea, IdeaShapedIntoInitiative, IdeaRepository
- `initiative-repository.ts`: InitiativeUpdate, InitiativeTasksUpdate, InitiativeRepository
- `initiative-threads.ts`: InitiativeThreadWaiting, InitiativeThreadOpening, InitiativeThreads
- `known-engine-cascade.ts`: EngineCascadePlace, StandInsApplying, EngineCascadeLevel, EngineInCascade, KnownEngineCascade
- `known-people.ts`: KnownPeople, KnownPerson
- `known-pipelines.ts`: KnownPipelines, KnownPipeline
- `known-projects.ts`: KnownProject, KnownPublishingMode, KnownProjectCommand, KnownProjects
- `model-prices.ts`: ModelPrices
- `new-projects.ts`: AddedProject, NewProjects
- `pdf-pages.ts`: PdfPages
- `project-branch-deletions.ts`: BranchCopy, BranchWork, BranchDeletionPreview, BranchDeletionRequest, BranchOwner, BranchDeletion, ProjectBranchDeletions
- `project-branch-publications.ts`: BranchPublicationRequest, BranchKind, BranchPublicationChoices, ProjectBranchPublications
- `project-git-state-operations.ts`: TaskGitStateRecordStart, TaskGitStateAnswer, ProjectGitStateOperations, GitStateOperationAuthor, GitStateOperationRecord, GitStateSnapshot, NamedGitStateOperationRecord
- `project-git-states.ts`: GitStateReadOptions, ProjectGitStates
- `project-initiative-branches.ts`: InitiativeBranchMaking, InitiativeBranchRemoval, ProjectInitiativeBranches
- `project-worktrees.ts`: TaskWorktree, TaskBranchCheckout, ProjectWorktrees
- `proposal-drafts.ts`: ProposedInitiativeChange, ProposedProject, WorkProposedChange, ProposalDrafts
- `queue-repository.ts`: HeldForRelease, EstimatesAtStart, QueueRepository
- `record-edits.ts`: RecordEdits
- `roadmap-repository.ts`: RoadmapUpdate, RoadmapItemMoved, RoadmapRepository
- `saved-drop-reason-repository.ts`: SavedDropReasonRepository
- `saved-view-repository.ts`: SavedViewRepository
- `session-initiatives.ts`: SessionInitiativeThread, SessionInitiatives
- `session-people.ts`: SessionPeople
- `session-tasks.ts`: SessionTasks
- `stage-results.ts`: TaskStageResults, TaskStageRunsOutline, StageResults
- `task-ci-failures.ts`: TaskCiFailures
- `task-decisions.ts`: TaskDecisions
- `task-gates.ts`: TaskGates
- `task-pull-requests.ts`: TaskPullRequest, TaskPullRequests
- `task-repository.ts`: TaskUpdate, NeighbourIds, PersonsTasksQuery, NewestTasksQuery, PersonsTasksRead, TaskRepository
- `task-stage-runs-now.ts`: UnfinishedStageRun, TaskStageRunsNow
- `task-threads.ts`: TaskThreadOpening, TaskThreadStarting, PersonsTaskThread, TaskThreadTitle, TaskThreads
- `task-tokens.ts`: EngineIdTokens, TaskTokens
- `thread-turns.ts`: ThreadTurns
- `usage-history.ts`: UsageHistory
- `wait-repository.ts`: WaitSaved, EveryWait, WaitRepository
- `work-files-space-mentions.ts`: WorkFilesSpaceMentions
- `work-ports.fixtures.ts`: UNKNOWN_PROJECT, KnownProjectsForTests, ProjectBranchPublicationsForTests, NewProjectsForTests, ProjectBranchDeletionsForTests, ProjectInitiativeBranchesForTests, ProjectWorktreesForTests, TaskPullRequestsForTests, TaskCiFailuresForTests, StageResultsForTests, aBranchStateForTests, ProjectGitStatesForTests, GIT_STATE_RECORDED_AT, GitStateRecordForTests, ProjectGitStateOperationsForTests, TaskStageRunsNowForTests, TaskGatesForTests, KnownPeopleForTests, KnownEngineCascadeForTests, WorkSettingsForTests, FireAlarmRepositoryForTests, SessionPeopleForTests, UNKNOWN_SESSION, IdeaCardsForTests, SessionTasksForTests, SessionInitiativesForTests, AskedAgain, TaskThreadsForTests, InitiativeThreadsForTests, ThreadTurnsForTests, TaskDecisionsForTests, ProposalDraftsForTests, UsageHistoryForTests, ModelPricesForTests, AccountWindowsForTests, AccountWindowRatiosForTests, DayUsageForTests, DayOutcomesForTests, TaskTokensForTests, TaskBasesForTests, IssueWriteBackForTests, ProjectFeaturesForTests, WorkPortsForTestsModule
- `work-search.ts`: SearchMatches, IdMatches, WorkSearch
- `work-settings.ts`: WorkSettings
- `worktree-files.ts`: WorktreeFile, WorktreeFileLimits, WorktreeFiles
- `zip-files.ts`: ZipFiles
