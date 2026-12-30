# Notifications: module map

## Owns

- Notifications (`notifications`): the kinds tree and routing (`domain/notification-kinds.ts`), each user's routing and timing (Account › Notifications), delivery (`NotificationDelivery`: quiet hours, phone held while at the desk, `PhonePush` bound to `RecordingPhonePush`), collapses and quiet-hours summaries.
- Now and the status strip as one shared read model (`NowService`, pushed whole as `now.changed`), Needs you, Waiting for you, Since you left, Tokens today, the Office status (`show_office_status`).
- Day figures (`DayFiguresModule`: `OfficeDayFigures`, `TaskOutcomeRepository`, `DayFigures`), held apart so Work's Days reads them without a module cycle.

## Talks to

- Reacts to the events of Work, Projects (CI failures), Pipelines, Conversations, People, Engine, Test instances, Actions, Experiments, Files and Busy work; only Telemetry's Stats calls it (`DayTokenHistory`).
- Shelf tools: `ToolVersionsWaiting`→`ShelfTools`, read again on `ShelfToolChanged`; `ToolRequestsWaiting`→`ToolRequests` (creates and questions), through `ToolRequestsWatch`; `ShelfToolCreateLimitReached`, `ShelfToolTokenLimitReached`/`Raised` and `ShelfToolBackgroundStopped`.
- What a tool tells the users itself: `ShelfToolNotified` raises it, and `ToolsOnShelf`→`ShelfTools` gives its name and mark.
- Ports: `WaitingInConversations`, `PullRequestsWaiting`→`PullRequestRecords`, `SkillUpdatesFound`→`SkillLibrary`, `OfficeUpdateAvailable`→`OfficeUpdates`, `StandInChoicesWaiting`→`StandInChoices`, `OfficeStatusCards`→`ThreadCards`, `OfficeInitiatives`, `ReadyAfterWaits`→Work's `WaitService`; Work's `FireAlarmService.read`. Bindings in [app.module.ts](../../app.module.ts).

## Traps

- In-app and desktop live in the browser: the service routes per user and sends `notification.raised` to that user's devices alone (`forwardToUser`); the web ignores `phone`.
- Test instance, Action run, CI failure, Routine and Experiment Outcomes are never batched (`isOutcome`): a new kind Since you left doesn't list joins them there.
- Since you left's Experiment lines are the `outcomes.experiment` rows, cleared ones too (`raisedSince`), so handling must never delete them.
- A `ci-run` pointer has a `taskId` only when it is about one Task: `task-opened` handles that one, `ci-runs-opened` every one.
- The repository reads only rows of a kind and pointer this release knows (`isKnownNotification`), so a newer release's are left out of every read after a rollback; never clear or rewrite them.
- Delivery runs on The Office's clock (`Schedule`), never `new Date()`; waits are in memory and set again at boot. The old `notifications.channels`, `held`, `phone_pushed_at`, `notification_routing` and `notification_timing` stay for the previous release, no longer written.
- A gathering Notification (`collapsed-outcomes`, `quiet-hours-summary`) is no kind of the tree; it is one user's own; handling it clears only what it replaced for that user.
- Delivery acts only on Notifications the clock has reached; tests raising on clocks of their own (2001, 2100) stay apart; the delivery test keeps its state in fixtures (`ports/delivery.fixtures.ts`).
- `user_activity.time_zone` comes from the browser's activity report (`POST /activity`, the latest wins, a report without one keeps it) and is the zone the phone words times in (`withTimeWorded`); null means the service's.
- Routing, timing and activity rows are by user and shared: tests use users of their own (`OfficeUsersForTests`, `signedInAs` with a random id).
- A Decision raises `needs-you.decision` only when it waits on the user on a Task or in an Initiative's Thread on no Task; never put to a Consultant or in a chat, but for a Thread a tool started where no user wrote (pointer `tool-thread`; writing there handles it) (a test publishing `DecisionOpened` gives its Thread a `home`).
- Waiting for you never joins `needsYou` (no tab title count, no Notification). Ready to shape and ready to start come from Work's waits (`ReadyAfterWaits`), read afresh on each wait, Idea, Initiative and Task event; never a Notification, never stored.
- `EventBus.publish` waits for handlers: Now is read and announced in the background (`announceInBackground`). `TokensCounted` reads only `tokensToday` onto the last Now; never make it read Now whole.
- Since you left is not in Now: a change announces `now.changed` even when Now is unchanged.
- "Today" is `officeDayOf`; an Office kind's `shortLine` is made by the same function as its line, never in a person's voice.
- Engine-down and window kinds are per engine id; a window `reset` only once its `resetsAt` came; a used-up window is handled only by `used-up-window-reset` or a later refusal.
- `office.files-space.unreachable` and `.full` point at `files-space` (the Files space); a release before Task e2917336 (unknown kinds and pointers left out) can't read that pointer. Each is raised once per Files space (`samePointer`), handled by Files' `FilesSpaceReachableAgain` or `FilesSpaceWriteSucceeded` and by `FilesSpaceRemoved`, never by a look.
- `office.shelf-tool.create-limit` and `.background-stopped` point at `shelf-tool`; each is raised once per tool while open, and handled only by opening that tool (the `shelf-tool` activity page). `needs-you.tool-request` points there with a `requestId`, and is handled only as the request ends, never by a look.
- `office.shelf-tool.token-limit` is also handled by a raised limit and as the office day turns (`dayTurn`, set again at boot).
- A tool's own (`tools.message.<tool id>`) is a kind a tool, in no list of the kinds: use `isToolMessageKind`. Muting is that level routed to no channel; never let the tool learn of it. Opening one (`POST /notifications/:id/opened`) handles it for every user, as do its tool opened or removed and the sweep after 7 days.
- Now and the Notifications hear of a tool's requests by `ToolRequestsChanged`, never by `ShelfToolRecordChanged`, which comes with every background run. `ToolRequestsWatch` also looks as the next request can't be answered any more, and once as The Office starts.
- The Stand-in choice raises one Notification per opening of the card, reacting to `StandInChoicesChanged` (not `StageAwaitsStandInChoice`); a test raising it clears it before and after.

## Spec

- [2.7 Notifications](../../../../../docs/spec/2.7-notifications.md), [screens/now.md](../../../../../docs/spec/screens/now.md), [screens/shell.md](../../../../../docs/spec/screens/shell.md), [screens/account.md](../../../../../docs/spec/screens/account.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

NotificationsModule, DayTokenHistory, DayTokens, DayFigures, DayFiguresModule

## Domain events

- `domain/notification-events.ts`: NotificationRaised, NotificationsCleared, RoutingChanged, TimingChanged
- `domain/now-events.ts`: NowChanged, ToolMessagesChanged, ToolRequestsChanged, ExperimentOutcomeKept

## HTTP routes (under `/api`)

- `GET /account/notifications/timing`: AccountNotificationsController.readTiming
- `PUT /account/notifications/timing`: AccountNotificationsController.setTiming
- `GET /account/notifications/routing`: AccountNotificationsController.readRouting
- `PUT /account/notifications/routing/:level`: AccountNotificationsController.setChannel
- `DELETE /account/notifications/routing/:level`: AccountNotificationsController.reset
- `GET /account/notifications/muted-tools`: AccountNotificationsController.readMutedTools
- `PUT /account/notifications/muted-tools/:toolId`: AccountNotificationsController.muteTool
- `DELETE /account/notifications/muted-tools/:toolId`: AccountNotificationsController.unmuteTool
- `GET /notifications`: NotificationsController.listOpen
- `POST /notifications/:id/opened`: NotificationsController.opened
- `GET /now`: NowController.read
- `GET /now/since-you-left`: NowController.readSinceYouLeft
- `POST /activity`: NowController.recordActivity

## Tables

- `adapters/postgres/notifications.schema.ts`: task_outcomes, user_activity, thread_token_counts, day_tokens, notifications, notification_deliveries, notification_routing, user_notification_routing, user_notification_timing, notification_timing

## Files

### ./

- `day-figures.module.ts`: DayFiguresModule
- `notifications.module.ts`: NotificationsModuleOptions, NotificationsModule

### adapters/http/

- `account-notifications.controller.ts`: AccountNotificationsController
- `notification-responses.ts`: toNotificationResponse, toNamedToolResponse, toTimingResponse, toRoutingResponse
- `notifications.controller.ts`: NotificationsController
- `now-responses.ts`: toNowResponse, toSinceYouLeftResponse
- `now.controller.ts`: NowController

### adapters/office-tools/

- `office-status-office-tools.ts`: OfficeStatusOfficeTools
- Tests: office-status-office-tools.full.test.ts

### adapters/phone/

- `recording-phone-push.ts`: RecordingPhonePush

### adapters/postgres/

- `notifications.schema.ts`: taskOutcomes, userActivity, threadTokenCounts, dayTokens, notifications, notificationDeliveries, notificationRouting, userNotificationRouting, userNotificationTiming, notificationTiming
- `postgres-notification-repository.ts`: PostgresNotificationRepository
- `postgres-notification-routing-repository.ts`: PostgresNotificationRoutingRepository
- `postgres-notification-timing-repository.ts`: PostgresNotificationTimingRepository
- `postgres-office-day-figures.ts`: PostgresOfficeDayFigures
- `postgres-task-outcome-repository.ts`: PostgresTaskOutcomeRepository
- `postgres-user-activity-repository.ts`: PostgresUserActivityRepository
- Tests: notifications-for-each-user-migration.test.ts, postgres-notification-repository.full.test.ts, postgres-office-day-figures.test.ts

### adapters/websocket/

- `notifications-web-events.ts`: NotificationsWebEvents

### application/

- `day-figures.ts`: FailedTaskOnDay, DayFigures
- `day-token-history.ts`: DayTokens, DayTokenHistory
- `notification-delivery.ts`: NotificationDelivery
- `notification-routing.ts`: NotAToolOnShelf, NotificationRouting
- `notification-service.ts`: TOKEN_LIMITS_SWEEP, TOOL_MESSAGES_SWEEP, Page, NotificationService
- `now-service.ts`: NowService
- `tool-requests-watch.ts`: TOOL_REQUESTS_LOOK, ToolRequestsWatch
- Tests: day-figures.test.ts, day-token-history.full.test.ts, notification-delivery.full.test.ts, notification-service.full.test.ts, now-service.full.test.ts, now-service.test.ts, since-you-left.test.ts, test-project-check.test.ts

### domain/

- `delivery.ts`: passesQuietHours, receivedOn, withQuietHours, deliveryOf, receivedBy, raisedBy, shownOf, isOutcome, outcomeToJoin, outcomesOf, collapsedOutcomes, quietHoursSummary, isHeld, emptiedGatherings, PhoneDelivery, phoneDeliveryOf, outcomesLine, summaryLine
- `notification-events.ts`: NotificationRaised, NotificationsCleared, RoutingChanged, TimingChanged
- `notification-kinds.ts`: NOTIFICATION_KINDS, NotificationKind, ToolMessageKind, toolMessageKind, isToolMessageKind, CHANNELS, Channel, ChannelSettings, Routing, DEFAULT_ROUTING, withEveryGroup, WINDOW_NEARLY_USED_PERCENT, levelsOf, ROUTING_LEVELS, isRoutingLevel, RoutedChannel, routedChannel, channelsOf, isGroup, withChannelSet, withLevelReset, withToolMuted, isToolMuted
- `notification-timing.ts`: TimeOfDay, QuietHours, NotificationTiming, DEFAULT_TIMING, minutesMs, inQuietHours, quietHoursEnd
- `notification.ts`: NamedTool, ToolMessageOpens, Pointer, GatheringKind, isKnownNotification, Notification, Delivery, ReceivedNotification, NotificationDraft, notificationOf, decisionWaiting, decisionWaitingOnInitiative, standInChoiceWaiting, decisionWaitingInToolThread, toolRequestWaiting, gateWaiting, taskDone, Failure, taskFailed, taskPaused, taskNotStarted, taskPausedByUsageWindow, UsedUpWindowWords, TIME, withTimeWorded, initiativeDone, TestInstanceWords, testInstanceRunning, testInstanceBuilt, testInstanceInstalled, testInstanceFailed, ActionRunWords, actionRunSucceeded, actionRunFailed, routineCouldNotStart, experimentCameOut, CiRunWords, ciFailureNotTheCodes, ciFailureLimitReached, windowNearlyUsed, windowReset, windowUsedUp, engineDown, officeUpdated, officeUpdateFailed, NamedFilesSpace, filesSpaceUnreachable, filesSpaceFull, shelfToolCreateLimit, BackgroundStopped, shelfToolBackgroundStopped, shelfToolTokenLimit, toolMessage, WindowReading, windowMove, windowHasReset, Handling, handles, samePointer
- `now-events.ts`: NowChanged, ToolMessagesChanged, ToolRequestsChanged, ExperimentOutcomeKept
- `now.ts`: OfficeTask, OfficeInitiative, InitiativeTaskCount, ShapingInitiative, NowFireAlarmWay, NowFireAlarm, TaskResume, OpenDecision, OffBoardTaskOnNow, OffBoardTaskFailure, StageOfTask, UsageWindow, EngineUsageWindows, WaitingDecision, WaitingInitiativeDecision, WaitingGate, StandInChoiceWaiting, WaitingStandInChoices, ToolVersionWaiting, ToolVersionWaitReason, WaitingToolVersion, ToolRequestWaiting, WaitingToolRequest, WaitingToolThreadDecision, NeedsYouItem, ProposalHome, OpenProposal, PullRequestNeedingAttention, OfficeUpdateTarget, OfficeUpdateFound, ShapingReply, WaitingProposal, WaitingPullRequest, WaitingSkillUpdates, WaitingOfficeUpdate, WaitingShapingReply, ReadyRecord, WaitingIdeaReadyToShape, WaitingInitiativeReadyToStart, WaitingForYouItem, CurrentStage, RunningTask, FinishedTask, QueuedOnNow, QueuedTask, AlarmPausedTask, AlarmGoingOnTask, FireAlarmOnNow, Desks, Now, ToolMessages, SinceYouLeft, FinishedExperiment, NEVER_LEFT, sinceYouLeftOf, StartedTask, NowParts, nowOf, waitingGateOf, currentStageOf
- `office-day.ts`: TokenKinds, NO_TOKENS, addTokenKinds, tokensGrown
- `office-status.ts`: officeStatusText
- `task-outcome.ts`: TaskOutcomeKind, TaskOutcome, latestPerTask
- `user-activity.ts`: AWAY_AFTER_MS, UserActivity, recordActivity
- Tests: delivery.full.test.ts, notification-kinds.full.test.ts, notification-timing.full.test.ts, notification.full.test.ts, now.full.test.ts, office-status.full.test.ts, user-activity.full.test.ts

### ports/

- `account-usage.ts`: AccountUsage
- `delivery.fixtures.ts`: NotificationTimingForTests, UserActivityForTests, NotificationsForTests
- `desk-limit.ts`: DeskLimit
- `known-people.ts`: KnownPeople
- `notification-repository.ts`: NotificationRepository
- `notification-routing-repository.ts`: NotificationRoutingRepository
- `notification-timing-repository.ts`: NotificationTimingRepository
- `notifications-ports.fixtures.ts`: OfficeTasksForTests, OfficeOffBoardTasksForTests, OfficeInitiativesForTests, ReadyAfterWaitsForTests, TaskStageProgressForTests, DeskLimitForTests, StartQueueForTests, KnownPeopleForTests, AccountUsageForTests, OfficeStatusCardsForTests, OfficeFireAlarmForTests, ResumePlansForTests, StandInChoicesWaitingForTests, ToolVersionsWaitingForTests, ToolRequestsWaitingForTests, ToolsOnShelfForTests, PullRequestsWaitingForTests, SkillUpdatesFoundForTests, OfficeUpdateAvailableForTests, WaitingInConversationsForTests, OfficeUsersForTests, NotificationsPortsForTestsModule
- `office-day-figures.ts`: ThreadTokens, OfficeDayFigures
- `office-fire-alarm.ts`: OfficeFireAlarm
- `office-initiatives.ts`: OfficeInitiatives
- `office-off-board-tasks.ts`: OfficeOffBoardTasks
- `office-status-cards.ts`: OfficeStatusCards
- `office-tasks.ts`: OfficeTasks
- `office-update-available.ts`: OfficeUpdateAvailable
- `office-users.ts`: OfficeUsers
- `phone-push.ts`: PhonePush
- `pull-requests-waiting.ts`: PullRequestsWaiting
- `ready-after-waits.ts`: ReadyAfterWaits
- `resume-plans.ts`: ResumePlans
- `skill-updates-found.ts`: SkillUpdatesFound
- `stand-in-choices-waiting.ts`: StandInChoicesWaiting
- `start-queue.ts`: StartQueue
- `task-outcome-repository.ts`: TaskOutcomeRepository
- `task-stage-progress.ts`: TaskStageProgress
- `tool-requests-waiting.ts`: ToolRequestsWaiting
- `tool-versions-waiting.ts`: ToolVersionsWaiting
- `tools-on-shelf.ts`: ToolsOnShelf
- `user-activity-repository.ts`: UserActivityRepository
- `waiting-in-conversations.ts`: WaitingInConversations
