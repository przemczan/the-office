# Files of `apps/service/src/modules/shelf-tools`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `shelf-tools.fixtures.ts`: CTO_CHAT, EVERYWHERE, A_USER, inProjects, pickedForAll, UNASKED_SESSION, CtosSession, CtosChat, SwitchedTabs, EchoingInternet, RECORDS, aTaskRecord, RecordedStats, officeRecords, RecordedRepositories, THREADS, RecordedThreads, MESSAGES, ATTACHMENTS, RecordedAttachments, INSTALLED_APPS, RecordedInstalledApps, RecordedPeople, RecordedQueue, TOOL_QUESTIONS_PROVIDERS, TOOL_SECRETS_PROVIDERS, officeRecordStandIns, RecordedCreates, RecordedWorkChanges, ScriptedRun, ScriptedContainers, untilStopped, SwitchedAlarm, shelfToolStandIns
- `shelf-tools.module.ts`: ShelfToolsModuleOptions, ShelfToolsModule
- `tool-files.fixtures.ts`: NAS, CLOUD, NAS_TOOLS, CLOUD_TOOLS, FilesInMemory, ChosenToolsFolder, toolFilesProviders

## adapters/containers/

- `background-runner.ts`: officeClock, BOOTSTRAP, startMessage, RunnerMessage, runnerMessage, placeIn
- `docker-background-containers.ts`: BACKGROUND_IMAGE, BACKGROUND_RUN_LABEL, OfficeLabels, containerArguments, DockerBackgroundContainers
- `runner-conversation.fixtures.ts`: NodeRun, runInNode
- `runner-conversation.ts`: RunLimits, RUN_LIMITS, converse
- `unisolated-background-containers.ts`: UnisolatedBackgroundContainers
- Tests: docker-background-containers-runtime.test.ts, docker-background-containers.test.ts, example-tools-in-background.test.ts, runner-conversation.test.ts

## adapters/conversations/

- `conversations-office-people.ts`: ConversationsOfficePeople
- `conversations-office-threads.ts`: ConversationsOfficeThreads
- `conversations-session-makers.ts`: ConversationsSessionMakers
- `conversations-tool-threads.ts`: ConversationsToolThreads
- `shelf-tool-mentions.ts`: ShelfToolMentions
- `tool-question-events.ts`: ToolQuestionEvents, sourceOf

## adapters/files/

- `folder-example-tools.ts`: FolderExampleTools
- `folder-office-fonts.ts`: FolderOfficeFonts

## adapters/files-spaces/

- `files-refusals.ts`: CalledPaths, forTool, forUser, reasonsOf
- `files-spaces-events.ts`: FilesSpacesEvents
- `files-spaces-tool-file-store.ts`: FilesSpacesToolFileStore
- `files-spaces-tools-folder-setting.ts`: FilesSpacesToolsFolderSetting
- Tests: files-refusals.test.ts

## adapters/github/

- `github-office-repositories.ts`: GitHubOfficeRepositories
- Tests: github-office-repositories.test.ts

## adapters/http/

- `open-tools.ts`: OpenTools
- `shelf-tool-calls.controller.ts`: ShelfToolCallsController
- `shelf-tool-create-responses.ts`: outcomeOf, toCreateRequest, toWaitingRequest, toRecordCreate
- `shelf-tool-data.controller.ts`: ShelfToolDataController
- `shelf-tool-files.controller.ts`: ShelfToolFilesController
- `shelf-tool-folder-responses.ts`: toFilesResponse, toToolsFolderResponse
- `shelf-tool-office-actions.controller.ts`: ShelfToolOfficeActionsController
- `shelf-tool-question-responses.ts`: toQuestionRequest, toWaitingQuestion, toRecordQuestion, toTokensToday
- `shelf-tool-record-responses.ts`: toRecordEntry, toWholeRun
- `shelf-tool-record.controller.ts`: ShelfToolRecordController
- `shelf-tool-refusals.filter.ts`: ShelfToolRefusalsFilter
- `shelf-tool-responses.ts`: toExampleResponse, toSummaryResponse, toReadingAppResponse, toGiver, toToolResponse, toRowProjects, toRemovedResponse, toDataResponse
- `shelf-tool-work-change-responses.ts`: toWorkChangeRequest, toWaitingWorkChange, toRecordWorkChange
- `shelf-tools-folder.controller.ts`: ShelfToolsFolderController
- `shelf-tools.controller.ts`: ShelfToolsController
- `tool-pages.controller.ts`: ToolPagesController
- `users-own-tab.ts`: UsersOwnTab
- Tests: shelf-tools.controller.test.ts

## adapters/installed-apps/

- `installed-apps-office-installed-apps.ts`: InstalledAppsOfficeInstalledApps

## adapters/internet/

- `answer-body.ts`: AnswerBody, readAnswerBody
- `node-internet.ts`: NodeInternetOptions, NodeInternet
- `outgoing-request.ts`: OutgoingRequest, outgoingRequest, redirectedRequest, headersToSend
- `scripted-internet.ts`: ScriptedAnswer, ScriptedInternet
- `workstation-networks.ts`: WorkstationSources, readWorkstationNetworks
- Tests: node-internet-secrets.test.ts, node-internet.test.ts, workstation-networks.test.ts

## adapters/office-actions/

- `shelf-tool-office-actions.ts`: ShelfToolOfficeActions

## adapters/office-tools/

- `guide-code.ts`: GUIDE_CODE, codeWords
- `shelf-tool-access-tool.ts`: ShelfToolAccessTool
- `shelf-tool-making-tools.ts`: ShelfToolMakingTools
- `shelf-tool-reading-tools.ts`: ShelfToolReadingTools
- `tool-answers.ts`: postVersion, answered
- `words-for-agents.ts`: toolLine, versionStateWords, toolWords, accessNowWords, fileWords, recordWords, runWords, guideWords
- Tests: words-for-agents.test.ts

## adapters/page-bridge/

- `page-bridge-operated-tabs.ts`: PageBridgeOperatedTabs

## adapters/postgres/

- `postgres-access-given-repository.ts`: PostgresAccessGivenRepository
- `postgres-background-repository.ts`: PostgresBackgroundRepository
- `postgres-refused-sites-repository.ts`: PostgresRefusedSitesRepository
- `postgres-saved-data-repository.ts`: PostgresSavedDataRepository
- `postgres-secret-uses-repository.ts`: PostgresSecretUsesRepository
- `postgres-shelf-tool-repository.ts`: PostgresShelfToolRepository
- `postgres-tool-creates-repository.ts`: PostgresToolCreatesRepository, untoldIfAnswered
- `postgres-tool-file-changes-repository.ts`: PostgresToolFileChangesRepository
- `postgres-tool-folder-repository.ts`: PostgresToolFolderRepository
- `postgres-tool-notifications-repository.ts`: PostgresToolNotificationsRepository
- `postgres-tool-questions-repository.ts`: PostgresToolQuestionsRepository
- `postgres-tool-secrets-repository.ts`: PostgresToolSecretsRepository, secretsSetOf
- `postgres-tool-tokens-repository.ts`: PostgresToolTokensRepository, usedOn
- `postgres-tool-work-changes-repository.ts`: PostgresToolWorkChangesRepository
- `previous-release-projects.ts`: OneChoice, StoredRowProjects, oneChoiceOf, rowProjectsOf
- `previous-release-versions.ts`: StoredWaitReason, StoredBackground, storedReasons, reasonsOf, storedBackground, backgroundOf
- `shelf-tools.schema.ts`: StoredDeclaration, StoredAccessGivers, StoredSiteGivers, UnsettledRequest, shelfTools, shelfToolVersions, shelfToolAccessGiven, shelfToolFileContents, shelfToolFiles, shelfToolValues, shelfToolSecrets, shelfToolDataCopies, shelfToolCopyValues, shelfToolCreates, shelfToolWorkChanges, shelfToolQuestions, shelfToolStartedTasks, shelfToolDayUse, shelfToolThreadCounts, shelfToolRefusedSites, shelfToolSecretUses, shelfToolRuns, shelfToolEvents, shelfToolFolders, shelfToolFolderLeftovers, shelfToolFileChanges, shelfToolNotifications
- `stored-data.ts`: Transaction, ToolRow, NEXT_REVISION, sizeOf, savedDataOf, applyDataChange
- `stored-secrets.ts`: applySecretsChange
- `tool-rows.ts`: rowOf, toolOf, declarationOf, storedDeclaration, doneBy
- Tests: previous-release-versions.test.ts

## adapters/projects/

- `projects-office-projects.ts`: ProjectsOfficeProjects

## adapters/telemetry/

- `telemetry-office-stats.ts`: TelemetryOfficeStats
- Tests: telemetry-office-stats.test.ts

## adapters/websocket/

- `shelf-tool-web-events.ts`: ShelfToolWebEvents

## adapters/wire/

- `tool-call-wire.ts`: checkedCall, onTheWire
- Tests: tool-call-wire.test.ts

## adapters/work/

- `work-office-alarm.ts`: WorkOfficeAlarm
- `work-office-attachments.ts`: WorkOfficeAttachments
- `work-office-creates.ts`: WorkOfficeCreates
- `work-office-queue.ts`: WorkOfficeQueue
- `work-office-work-changes.ts`: WorkOfficeWorkChanges
- `work-office-work.ts`: WorkOfficeWork
- `work-tool-events.ts`: WorkToolEvents
- Tests: work-office-work-changes.test.ts, work-office-work.test.ts, work-tool-events.test.ts

## application/

- `fetched-files.ts`: FetchedFiles
- `file-changes.ts`: FILE_CHANGES_SWEEP, FileChanges
- `folder-write-gate.ts`: FolderWriteGate
- `installed-app-reads.ts`: InstalledAppReads
- `office-reads.ts`: OfficeReads
- `office-stats-registry.ts`: OfficeStatsRegistry
- `refused-sites.ts`: REFUSED_SITES_SWEEP, RefusedSites
- `repository-reads.ts`: RepositoryReads
- `request-limits.ts`: RequestLimits
- `run-office.ts`: RunOffice
- `running-tool.ts`: runningTool, refuseGone
- `session-made-in.ts`: madeInSession, refuseWithoutWeb
- `shelf-tools.ts`: FIRST_VERSION, REMOVED_TOOLS_SWEEP, MadeIn, VersionReview, VersionChange, WaitingToolVersion, ToolReadingApp, ShelfTools
- `thread-and-attachment-reads.ts`: ThreadAndAttachmentReads
- `told-causes.ts`: TOLD_CAUSES_MS, ToldCauses
- `tool-calls.ts`: OpenedTool, ToolCalls
- `tool-creates.ts`: REFUSED_CREATES_SWEEP, CreatedByTool, WaitingRequest, ToolCreates
- `tool-data.ts`: DATA_COPIES_SWEEP, ToolData
- `tool-events.ts`: Happening, ToolEvents
- `tool-examples.ts`: ToolExamples
- `tool-file-calls.ts`: ToolFileCalls
- `tool-folder-moves.ts`: ToolFolderMoves
- `tool-folder-views.ts`: FilesTrouble, ShownFolder, FolderInList, ToolsFolderOverview, ToolFolderViews
- `tool-folders.ts`: TOOL_FOLDERS_SETTLE, SIZES_TOLD_MS, ToolFolders
- `tool-notifications.ts`: OLD_NOTIFICATIONS_SWEEP, ToolNotifications
- `tool-pages.ts`: GivenPass, PageFile, ToolPages
- `tool-questions.ts`: OLD_QUESTIONS_SWEEP, AskedQuestion, PutQuestion, WaitingToolQuestion, ToolQuestions
- `tool-record.ts`: OLD_RUNS_SWEEP, ACCESS_GIVEN_SWEEP, RecordEntry, ToolRecord
- `tool-requests.ts`: WaitingToolRequest, ToolRequests
- `tool-runs.ts`: TRIED_AGAIN_MS, ToolRuns
- `tool-schedule-clock.ts`: ToolScheduleClock
- `tool-secrets.ts`: SECRET_USES_SWEEP, ToolSecrets
- `tool-tokens.ts`: OLD_TOKENS_SWEEP, UsedToday, TokensToday, ToolTokens
- `tool-work-changes.ts`: REFUSED_WORK_CHANGES_SWEEP, ChangedByTool, WaitingToolWorkChange, ToolWorkChanges
- Tests: installed-app-reads.test.ts, repository-reads.test.ts, run-office.test.ts, shelf-tools.test.ts, thread-and-attachment-reads.test.ts, tool-calls.test.ts, tool-creates.test.ts, tool-folders.test.ts, tool-questions.test.ts, tool-reads.test.ts, tool-runs.test.ts, tool-secrets.test.ts, tool-tokens.test.ts, tool-work-changes.test.ts

## domain/

- `access-by-person.ts`: RowToGive, AccessToGive, GivingPerson, VersionWork, GivenByPerson, givenByPerson, countedFor
- `access-given.ts`: AccessGivers, SiteGivers, GivenRow, AccessGiven, giversOfAllowed, giversOfSites, accessGiven, withGiver
- `address-rules.ts`: AddressPlace, WorkstationNetworks, placeOf, strictestPlace, isSameAddress
- `author-words.ts`: authorWords
- `background-limits.ts`: RUN_MS, RUN_MEMORY_MEGABYTES, RUN_PROCESSORS, RUN_PROCESSES, RUN_FILES_MEGABYTES, LOG_LINES, LOG_LINE_LENGTH, MESSAGE_BYTES, RUN_OUTPUT_BYTES, RUN_OUTPUT_LINES, BETWEEN_STARTS_MS, RUNS_AT_ONCE, WAITING_EVENTS, EVENT_TRIES, RUNS_KEPT_DAYS, FAILED_RUNS_IN_A_ROW, RUNS_AN_HOUR
- `background-run.ts`: BackgroundRunState, BackgroundError, RunEvent, ReadKind, ReadCounts, RepositoryCount, InstalledAppCount, RequestCount, FileCounts, NO_FILE_CHANGES, RunWork, ToolRun, WholeToolRun, RecentRuns, LISTED_EVENTS, stopAfter, storableText
- `content-type.ts`: contentTypeOf
- `declaration.ts`: DECLARATION_FILE, NEWEST_FORMAT, BackgroundPart, Declaration, DECLARATION_DEFAULTS, DeclarationRead, readDeclaration
- `file-references.ts`: referenceProblems
- `guide-example.ts`: GUIDE_EXAMPLE
- `installed-app-read.ts`: APP_READING_MS, AppReading, InstalledAppRead, OfficeInstalledApp, InstalledAppAnswer, isInstalledAppRead
- `internet-limits.ts`: REQUEST_MS, SENT_BYTES, RECEIVED_BYTES, REDIRECTS, REQUESTS_AT_ONCE, REQUESTS_A_MINUTE
- `named-sites.ts`: NamedSites, AllowedSites, NAMED_SITES, IsPrivateReading, isPrivateReading, siteNameProblems, siteOf, isAllowedSite, isWrittenAsHome, isIpAddress, SitesBeyond, sitesBeyond, sitesInUse, SitesChange, changedSites, chosenSites
- `office-css.ts`: SANS_FONT, MONO_FONT, OFFICE_FONTS, ToolLook, officeCss
- `office-js.ts`: OFFICE_JS, BACKGROUND_OFFICE_JS
- `office-read.ts`: OfficeRead, StatsSplit, TaskPlace, TASKS_A_PAGE
- `peer-connections.ts`: withoutPeerConnections
- `refused-site.ts`: OTHER_SITES, SITES_A_RUN, REFUSED_SITES_AN_HOUR, RefusedSite, RefusedSiteEntry, SiteRefusals, recordedSite
- `repository-address.ts`: addressWithoutSignIn
- `repository-read.ts`: REPOSITORY_READS_AN_HOUR, REPOSITORY_ANSWER_KEPT_MS, RepositoryRead, RepositoryAnswer, isRepositoryRead
- `request-headers.ts`: isSetByTheOffice, isValidHeader
- `row-installed-apps.ts`: ToolInstalledApps, ROW_OF_READING, APP_READINGS, ROWS_WITH_INSTALLED_APPS, withRowInstalledApps, installedAppsOfAllowed, readingsOfApp
- `row-people.ts`: ToolPeople, ROWS_WITH_PEOPLE, withRowPeople, refuseUnlessAskable, peopleOfAllowed
- `row-projects.ts`: RowProjects, ToolProjects, NOTHING_PICKED, ROWS_WITH_PROJECTS, takesOfficeWide, isNothingPicked, isInRow, areAllInRow, withRowProjects, projectsOfAllowed
- `saved-data.ts`: VALUE_NAME_LENGTH, VALUE_BYTES, DATA_BYTES, DATA_VALUES, KEPT_COPIES, COPY_KEPT_DAYS, DataSize, CopyBefore, DataCopy, SavedData, DataChange, copyKeptUntil, oldestCopyKept, needsOlderData, dataAsVersionStarts, DataFormats, refuseUnlessReadable, convertsDataTo, refuseBadName, StoredValue, storedValue, refusePastLimits
- `scripts-in-html.ts`: scriptInHtmlProblems
- `secret-mask.ts`: SecretMask, secretMask
- `shelf-tool-events.ts`: ShelfToolChanged, ShelfToolDataChanged, ShelfToolRecordChanged, ShelfToolCreateLimitReached, ShelfToolNotified, ShelfToolTold, RequestOutcome, ShelfToolRequestAnswered, ShelfToolQuestionAnswered, ShelfToolTokenLimitReached, ShelfToolTokenLimitRaised, ShelfToolBackgroundStopped, ShelfToolFoldersChanged
- `shelf-tool-refused.ts`: ShelfToolRefused, ShelfToolNotFound
- `shelf-tool.ts`: UserMention, ShelfToolAuthor, ShelfToolDetails, BackgroundStopReason, BackgroundStop, DoneBy, ShelfTool, ToolVersion, KEPT_VERSIONS, REMOVED_KEPT_DAYS, deletedForGoodAt, oldestKeptVersion, LineLimits, LINE_LIMITS, checkedDetails, lineProblems, runsInBackground, runsOnSchedule, runsWhileClosed, withNextDue, versionToChange, refuseUnlessNewest
- `thread-and-attachment-read.ts`: MESSAGES_A_PAGE, ATTACHMENT_TEXT_LENGTH, ATTACHMENT_FILE_BYTES, ThreadHome, AttachmentHome, ThreadOrAttachmentRead, ThreadLine, MessageLine, AttachmentLine, ZipFileLine, opensAttachment, ThreadOrAttachmentAnswer, isThreadOrAttachmentRead
- `token-limit.ts`: refuseWithoutTokenLimit
- `tool-access.ts`: BACKGROUND_ACCESS, SCHEDULE_ACCESS, FILES_ACCESS, DECLARED_ACCESS_KEYS, accessOfCall, mayNotOf, ToolAccess, AskedFiles, AskedAccess, reasonFor, settingAsked, isAccessKey, askedKeys, withAccess, narrowedTo, askedBeyond, ACCESS_KEYS, FILES_SETTINGS, AccessKey, AccessSetting, FilesSetting
- `tool-call.ts`: ToolCallRefusalCode, ToolCallRefused, pickedFor, SiteNotNamed, ToolRequest, ToolRequestAnswer, ToolCall
- `tool-create.ts`: CreateContent, storableContent, CreatedRecord, OfficeCreate, accessToCreate, CreateAskedFirst, CreateState, CreateSource, NewToolCreate, RefusedCreate, ToolCreateEntry, RecordPlace, CREATES_AN_HOUR, REFUSALS_KEPT_DAYS, anHourBefore, OldestAnswerable, oldestAnswerable, answerableUntil, WaitingCreate, oldestRefusalKept, refusedTitle
- `tool-event.ts`: SCHEDULE_DUE, DECLARED_EVENT_KINDS, accessOfEvent, ToolEvent, isDeclaredEventKind, OfficeEvent, mayBeTold, mayStartRun, TOOL_EVENT_KINDS, ToolEventKind
- `tool-file.ts`: FILE_CALL_BYTES, ToolFilesCall, isFilesCall, isReadingFiles, FileDeleted, changeMade, ToolFileEntry, FileToOpen, ToolFileRead
- `tool-files.ts`: ToolFile, ListedFile, TextEdit, WrittenFile, FilesChange, WRITTEN_FILE_BYTES, FETCHED_FILE_BYTES, VERSION_FILES, VERSION_BYTES, OFFICE_FILES, OFFICE_FONTS_FOLDER, pathProblem, textOf, changeFiles
- `tool-folder.ts`: FolderMoveState, FilesSpacePlace, FolderLanding, ToolFolder, FolderLeftover, ToolFilesEntry, ToolFileChange, isMoving, isUnderWay, isMoveOpen
- `tool-notification.ts`: NOTIFICATION_LENGTH, NOTIFICATIONS_A_DAY, ADDRESS_LENGTH, OpenedRecord, NotificationOpens, ToolTellingCall, ToolNotificationEntry, notificationText, refuseBadAddress
- `tool-page-policy.ts`: toolPageHeaders
- `tool-question.ts`: ToolPeopleCall, AskablePerson, QUESTIONS_AN_HOUR, QUESTION_LENGTH, MATERIAL_LENGTH, QuestionText, storableQuestion, refuseBadLength, QuestionSource, QuestionContent, QuestionAskedFirst, ToolQuestionOutcome, ToolQuestionState, NewToolQuestion, RefusedQuestion, refusedQuestion, ToolQuestionEntry, QuestionPlace, WaitingQuestion, QuestionEnding, UntoldQuestion
- `tool-schedule.ts`: TimesOfDay, EverySoOften, ToolSchedule, EVERY_DAY, MINUTES_APART, EVERY_MINUTES, scheduleProblems, chosenSchedule, inOrder, isSameSchedule, nextDueAfter, DueTimes, dueSince
- `tool-secret.ts`: DeclaredSecret, DeclaredSecrets, RequestSecret, SetSecret, SecretToKeep, SecretsChange, SecretCount, SecretUse, SecretUseEntry, SECRETS, SECRET_VALUE_LENGTH, isForDevice, isSentInTheOpen, isSecretFor, unusableSecrets, declaredSecret, isSameUse, secretProblems, secretValueProblem
- `tool-tokens.ts`: TokenSource, ThreadCount, UsedByEntry, heldAtTokenLimitWords, startAtTokenLimitWords, tokenLimitWords
- `tool-work-change.ts`: WorkChangeKind, ChangedRecord, FieldChange, ChangedFields, AskedWorkChange, OfficeWorkChange, WorkChangeContent, accessToChange, kindsLimitedWith, workChangesAnHour, isEmptyChange, storableWorkChange, WorkChangeAskedFirst, WorkChangeState, NewWorkChange, RefusedWorkChange, WorkChangeEntry, WaitingWorkChange
- `version-review.ts`: MakerRights, MakerLack, WaitReason, makerLacks, withSecretsLack, withoutSecretsLack, withOlderData, withoutOlderData
- Tests: access-by-person.test.ts, address-rules.test.ts, file-references.test.ts, named-sites.test.ts, office-js.test.ts, peer-connections.test.ts, repository-address.test.ts, row-people.test.ts, scripts-in-html.test.ts, secret-mask.test.ts, shelf-tool-examples.test.ts, tool-access.test.ts, tool-files.test.ts, tool-page-policy.test.ts, tool-schedule.test.ts, tool-secret.test.ts

## ports/

- `access-given-repository.ts`: AccessGivenEntry, AccessGivenRepository
- `background-containers.ts`: BackgroundProgram, BackgroundOffice, BackgroundEnd, ContainersUnavailable, BackgroundContainers
- `background-repository.ts`: WaitingTool, RunToStart, StartedRun, EndedRun, RunningTool, BackgroundRepository
- `example-tools.ts`: ExampleTool, ExampleTools
- `internet.ts`: RequestRules, Internet
- `office-alarm.ts`: OfficeAlarm
- `office-attachments.ts`: OwnedAttachment, OfficeAttachments
- `office-creates.ts`: CreatingTool, OfficeCreates
- `office-fonts.ts`: OfficeFonts
- `office-installed-apps.ts`: OfficeInstalledApps
- `office-people.ts`: QuestionToPut, RefusalOfStart, OfficePeople
- `office-queue.ts`: HoldOfStarts, OfficeQueue
- `office-records.ts`: ProjectRecord, TaskRecord, WholeTaskRecord, InitiativeRecord, RoadmapItemRecord, RoadmapRecord, IdeaRecord, ReadProjects, TasksQuery, OfficeProjects, OfficeWork, WeekFigures, Spend, FiguresOverTime, OverTimeQuery, OfficeStats
- `office-repositories.ts`: OfficeRepositories
- `office-threads.ts`: OfficeThreads
- `office-work-changes.ts`: OfficeWorkChanges
- `operated-tabs.ts`: OperatedTabs
- `refused-sites-repository.ts`: RefusedSitesRepository
- `saved-data-repository.ts`: DataOfCall, SavedValue, ValuesReader, ValuesWriter, SavedDataRepository
- `secret-uses-repository.ts`: SecretUsesRepository
- `session-makers.ts`: SessionMaker, SessionMakers
- `shelf-tool-repository.ts`: KeptVersion, ToolWithWaiting, ListeningTool, VersionToUse, ToolToChange, ToolChange, NewVersion, ShelfToolRepository
- `tool-creates-repository.ts`: CreateLimit, CreateAnswer, AnsweredCreate, UnfinishedCreate, UntoldCreate, ToolCreatesRepository
- `tool-file-changes-repository.ts`: ToolFileChangesRepository
- `tool-file-store.ts`: FolderChanger, FolderPlace, StoredFolder, FolderSize, FilesSpaceStanding, FolderRename, FolderMove, FolderMoved, ToolFileStore
- `tool-folder-repository.ts`: FolderOfTool, ToolFolderRepository
- `tool-notifications-repository.ts`: ToolNotificationsRepository
- `tool-questions-repository.ts`: QuestionLimit, QuestionAnswer, AnsweredQuestion, ToolQuestionsRepository
- `tool-secrets-repository.ts`: ToolSecretsRepository
- `tool-threads.ts`: ToolVersionMade, ToolThreads
- `tool-tokens-repository.ts`: StartedTask, ToolTokensRepository
- `tool-work-changes-repository.ts`: WorkChangeLimit, WorkChangeAnswer, AnsweredWorkChange, UntoldWorkChange, ToolWorkChangesRepository
- `tools-folder-setting.ts`: ToolsFolderSetting
