# Files of `apps/service/src/modules/notifications`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `day-figures.module.ts`: DayFiguresModule
- `notifications.module.ts`: NotificationsModuleOptions, NotificationsModule

## adapters/http/

- `account-notifications.controller.ts`: AccountNotificationsController
- `notification-responses.ts`: toNotificationResponse, toNamedToolResponse, toTimingResponse, toRoutingResponse
- `notifications.controller.ts`: NotificationsController
- `now-responses.ts`: toNowResponse, toSinceYouLeftResponse
- `now.controller.ts`: NowController

## adapters/office-tools/

- `office-status-office-tools.ts`: OfficeStatusOfficeTools
- Tests: office-status-office-tools.full.test.ts

## adapters/phone/

- `recording-phone-push.ts`: RecordingPhonePush

## adapters/postgres/

- `notifications.schema.ts`: taskOutcomes, userActivity, threadTokenCounts, dayTokens, notifications, notificationDeliveries, notificationRouting, userNotificationRouting, userNotificationTiming, notificationTiming
- `postgres-notification-repository.ts`: PostgresNotificationRepository
- `postgres-notification-routing-repository.ts`: PostgresNotificationRoutingRepository
- `postgres-notification-timing-repository.ts`: PostgresNotificationTimingRepository
- `postgres-office-day-figures.ts`: PostgresOfficeDayFigures
- `postgres-task-outcome-repository.ts`: PostgresTaskOutcomeRepository
- `postgres-user-activity-repository.ts`: PostgresUserActivityRepository
- Tests: notifications-for-each-user-migration.test.ts, postgres-notification-repository.full.test.ts, postgres-office-day-figures.test.ts

## adapters/websocket/

- `notifications-web-events.ts`: NotificationsWebEvents

## application/

- `day-figures.ts`: FailedTaskOnDay, DayFigures
- `day-token-history.ts`: DayTokens, DayTokenHistory
- `notification-delivery.ts`: NotificationDelivery
- `notification-routing.ts`: NotAToolOnShelf, NotificationRouting
- `notification-service.ts`: TOKEN_LIMITS_SWEEP, TOOL_MESSAGES_SWEEP, Page, NotificationService
- `now-service.ts`: NowService
- `tool-requests-watch.ts`: TOOL_REQUESTS_LOOK, ToolRequestsWatch
- Tests: day-figures.test.ts, day-token-history.full.test.ts, notification-delivery.full.test.ts, notification-service.full.test.ts, now-service.full.test.ts, now-service.test.ts, since-you-left.test.ts, test-project-check.test.ts

## domain/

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

## ports/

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
