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

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: AttachmentContentsOfWork, BranchCleanup, ConversationsThreadTurns, DoneTaskEstimates, DroppedInitiativeTasks, DroppedTaskDecisions, FileJudgements, FilesSpaceEntries, FilesSpaceEntriesFound, FilesSpaceEntryFound, FilesSpaceWorkChanges, FireAlarmService, HandoverNoteMentions, InitiativeArchiving, InitiativeService, OffBoardTaskReader, OfficeLimits, PlanningAfterRestart, QueueService, RoutineCapParks, StageScreenshots, TaskArchiving, TaskRecords, TaskService, TaskTimelineTimes, ThreadWorkPlaces, ThreadWorktrees, UsageWindowResumes, WaitService, WorkEngineLevels, WorkEngineLevelsModule, WorkLinkedFrom, WorkModule
- `apps/service/src/modules/actions`: AlarmSounded, FireAlarmService, InitiativeNotFound, InitiativeService, TaskService, initiativeBranchOf
- `apps/service/src/modules/activity`: QueueOrderChanged, TaskLeftQueue, TaskQueueReasonsChanged, TaskQueued, TaskResumed, TaskStateChanged, TaskStopped
- `apps/service/src/modules/devices`: ATTACHMENT_SIZE_LIMIT, AlarmSounded, AllClearGiven, FireAlarmService, SCREENSHOT_SIZE_LIMIT, TaskConnectedDevice, TaskConnectedDevices, TaskService, TaskStateChanged
- `apps/service/src/modules/experiments`: AlarmSounded, AllClearGiven, EngineUses, FireAlarmService, FreeDesks, OwnCapHolds, TaskRefused, TaskService
- `apps/service/src/modules/installed-apps`: AlarmSounded, FireAlarmService
- `apps/service/src/modules/notifications`: AlarmSounded, AllClearGiven, IdeaCaptured, IdeaDropped, IdeaEdited, IdeaRestored, IdeaShaped, IdeaShapedIntoInitiative, InitiativeCreated, InitiativeStateChanged, OfficeWideLimitChanged, QueueOrderChanged, TaskAddedToInitiative, TaskCreated, TaskDiscarded, TaskLeftQueue, TaskMovedToProject, TaskNotStartedInAutoMode, TaskPaused, TaskQueueReasonsChanged, TaskQueued, TaskResumed, TaskStarted, TaskStateChanged, TaskStopped, TaskTakenOutOfInitiative, WaitAdded, WaitRemoved, WaitsChangedOnShaping
- `apps/service/src/modules/pipelines`: AlarmSounded, LEFT_THE_WORKSTATION, ReleasedWorktree, STARTED_STATES, StartOverWork, StartedOverWork, StartingOverUser, TASK_STATE_NAMES, TaskDependencyRemoved, TaskEngineChange, TaskEngineChecks, TaskLocks, TaskLocksModule, TaskMovedToProject, TaskParked, TaskParks, TaskPaused, TaskPipelineConfirmed, TaskResumed, TaskStageEdits, TaskStartOvers, TaskStarted, TaskStartedOver, TaskStateChanged, TaskStopped, TaskWorktreeReleases, WorktreeReleaseRefused, WorktreeReleaseRequest
- `apps/service/src/modules/routines`: EngineUses, RoutineTaskNotStarted, RoutineTaskStandings, RoutineTasks, TaskLeftQueue, TaskQueueReasonsChanged, TaskQueued, TaskRefused, TaskService, TaskStarted, TaskStateChanged
- `apps/service/src/modules/run-environments`: AlarmSounded, AllClearGiven, FireAlarmService, OffBoardTaskStart, RunEnvironmentSetUps, TaskParked, TaskStateChanged, toOffBoardTaskStartResponse
- `apps/service/src/modules/shelf-tools`: AlarmSounded, AllClearGiven, AttachmentReadings, AttachmentRefused, ChangedSince, FireAlarmService, IdeaCaptured, IdeaDropped, IdeaRefused, IdeaService, IdeaShaped, IdeaShapedIntoInitiative, InitiativeService, InitiativeStateChanged, QueueService, RecordWithAttachments, RoadmapService, StartService, TaskCreated, TaskLeftQueue, TaskQueued, TaskRefused, TaskReopened, TaskService, TaskStarted, TaskStartedOver, TaskState, TaskStateChanged, ToolCreator, ToolStartHolds, isOffBoardTask
- `apps/service/src/modules/test-instances`: InitiativeNotFound, InitiativeService, InitiativeStateChanged, initiativeBranchOf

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

[FILES.md](FILES.md) lists every file with what it exports.
