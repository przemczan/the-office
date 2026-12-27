# Shelf tools: module map

## Owns

- The rules of a Tool version's files: `changeFiles`, `tool.json` (`readDeclaration`) and what they load (`referenceProblems`).
- The tools, their versions and files (`ShelfTools`), and the sweep of removed ones.
- The one way in from a tool (`ToolCalls`, behind `POST /shelf-tools/:toolId/calls` for an open page and `RunOffice` for a run): each call is checked first. `office.js` (`domain/office-js.ts`) is the tool's end.
- What a tool reads of The Office (`OfficeReads`): narrowed to its access row's Projects (`domain/row-projects.ts`), mapped field by field.
- Its reads of a repository (`RepositoryReads`), Threads and Attachments (`ThreadAndAttachmentReads`, a record only when all its Projects are picked) and Installed apps (`InstalledAppReads`).
- The people picked for a tool to ask (`domain/row-people.ts`) and its questions to them (`ToolQuestions` on `shelf_tool_questions`), told by `question.answered`.
- The tokens of its office day (`ToolTokens` on `shelf_tool_day_use`, `shelf_tool_thread_counts` and `shelf_tool_started_tasks`): its questions, and the Tasks started in their Threads or by the tool.
- What a tool creates (`ToolCreates` on `shelf_tool_creates`), and changes, drops and starts (`ToolWorkChanges` on `shelf_tool_work_changes`): checked, asked first where set, limited an hour, made by Work and kept in the record.
- What tools are told of (`ToolEvents`): open pages by `ShelfToolTold`, the background part from `shelf_tool_events`.
- The background runs (`ToolRuns` on `shelf_tool_runs`): when one starts, waits, is stopped or cut. `BackgroundContainers` runs each in Docker, `background-runner.ts` inside.
- The due times of its schedule (`ToolScheduleClock`). Its Notifications (`ToolNotifications`), and the record (`ToolRecord`), with the open pages' file changes (`FileChanges`).
- Each tool's own folder (`ToolFolders`): used by `ToolFileCalls`, seen by `ToolFolderViews`, moved by `ToolFolderMoves`.
- A tool's saved data and its copies (`SavedDataRepository`, `ToolData`).
- The internet and the home network (`NodeInternet`, `domain/address-rules.ts`), and files fetched for an Agent (`FetchedFiles`).
- The named sites (`domain/named-sites.ts`), those refused to an open page (`RefusedSites`), and what closes the ways round them: `domain/tool-page-policy.ts`, `domain/peer-connections.ts` and `domain/scripts-in-html.ts`.
- The secrets a user types (`domain/tool-secret.ts`, `ToolSecrets` on `shelf_tool_secrets` and `shelf_tool_secret_uses`): `NodeInternet` sends and masks one.
- The page passes, in memory, and what they open (`ToolPages`), below `/tool-pages/` by `ToolPagesController`.
- Who gave each access (`AccessGivenRepository`), and what a person may give (`domain/access-by-person.ts`).
- The example tools (`ToolExamples`) and the Agents' guide (`guideWords`).

## Talks to

- Conversations: whose session a call came from (`SessionMakers`), the Threads and their version cards (`ToolThreads`), who a tool may ask and the Threads it does in (`ToolQuestionThreads`), how those end and what they use (`ToolQuestionEvents`), and the tools a message mentions (`ShelfToolMentions`).
- Page bridge: whether an Agent may operate the user's tab (`OperatedTabs`), from which no tool is switched on, deleted for good, given access, has its data read or changed, or has a call or a create answered (`UsersOwnTab`).
- People: whether the session's person has Web and runs any command (`RoleCards`), which decides whether their version waits; Conversations' `AllowChanges` says whether they may in that Thread.
- Projects, Work and Telemetry: the records and figures `office.read` answers, one adapter each; Telemetry's through `OfficeStatsRegistry`, filled by [shelf-tool-stats-registration.ts](../../shelf-tool-stats-registration.ts).
- Work: `OfficeCreates` makes the Idea or Task through `IdeaService` and `TaskService`, and says whether the fire alarm stops it; `OfficeWorkChanges` changes, drops and starts (`StartService`) alike. `OfficeQueue` tells Work's `ToolStartHolds` when a tool's tokens hold its queued Tasks. `WorkToolEvents` takes its events, its alarm and the Tasks' starts.
- Conversations' `WorkThreadReadings` and Work's `AttachmentReadings`: neither knows a chat.
- GitHub: `GitHubRepositoryReads`, by `adapters/github/`; no token comes over it.
- Installed apps: `InstalledAppsForTools`, which holds the 5 minutes between readings; nothing of a Server comes over it. That module never imports this one.
- Files: `KeptFolders`, `ToolsFolder`, `FilesSpaces` and `FilesSpaceCopies`, through `adapters/files-spaces/` alone, which says their refusals in a tool's or a user's words; `FilesSpacesEvents` takes their events. Files never imports this module.
- Notifications reads `ShelfToolCreateLimitReached`, `ShelfToolBackgroundStopped` and `ShelfToolTokenLimitReached`; for Needs you `ShelfTools.waitingVersions` and `ToolRequests.waitingRequests`, on `ShelfToolChanged` and `ShelfToolRecordChanged`.
- Routines: a schedule's forms and due times, from its `index.domain.ts` alone.
- Activity reads `ToolRuns.running`, on `ShelfToolRecordChanged`.
- Engine: `OfficeToolRegistry`, for its Office actions and its hand-written tools.
- The web, by `shelf-tool.changed` for every change, `shelf-tool.record-changed`, `shelf-tool.folders-changed` for the tools' folders, and `shelf-tool.data-changed`.

## Traps

- `versionInUse` is null while a tool's first version waits: `runningTool` refuses its calls.
- `toolBehind()` (`platform/events/`) tells which tool's Thread an Office tool call came from; work that outlives the call leaves it by `runWithToolBehind(undefined, …)`, as the Stages' walk does.
- A question's end stays on its row (`untold_outcome`) until told, and so does the end of a create or change (`unsettled`); `ToolRequests.settle`, as The Office starts, ends what the stop cut short.
- A change is made from the version that waits, else the one in use, checked under the tool's row lock (`refuseUnlessNewest`).
- A file's bytes are kept once by their hash; the sweep locks their table.
- `/tool-pages/` is open without sign-in: the pass in the address stands in for it, so telemetry skips it; `localRequestRefusal` lets `Origin: null` through there alone.
- Only `ToolCalls` answers a tool. Which tool calls is The Office's page's word (`OpenedTool`), never in the call itself; the contract's strict schemas refuse a call that names one.
- `NodeInternet` connects to the address it checked and never looks the name up again, checking a site before its lookup and on each redirect; anything that sends a tool's request goes through it.
- A tool is held by `sites` (null is the whole internet, an empty list no site), not by its version in use: a version used without the whole internet leaves the sites of before (`sitesInUse`).
- What a tool may be allowed is one list, `@the-office/contracts/shelf-tool-access-list`, which `domain/` and `application/` alone may import: a new power starts there.
- Never import Telemetry's module: it reads Notifications, which imports this one, hence the registry.
- In `OfficeReads` write each answer's fields out, never spread a record, and pass the row's Projects as `SeenProjects`: an empty list is no Project, where a filter elsewhere may take it for every one.
- `shelf_tools.projects` is for the release before alone, written and read by `previous-release-projects.ts` beside `row_projects`: never an empty list, which fails that release's whole shelf. When that release changed it since, it wins.
- A new maker lack or event kind is one the release before can't read: `previous-release-versions.ts` stores a version within what it knows, the rest beside.
- A row's Projects go with its access: `ShelfTool.projects` only ever has rows that are allowed (`projectsOfAllowed`).
- A create is in the record before Work makes it, and is turned to refused when Work doesn't. The limit is counted under the tool's row lock.
- A run's tool code may write any line of the runner's conversation: check each as the tool's own. Read it in linear time.
- A tool's events and runs change under its row lock. `AFTERWARDS` says what becomes of a run's events as it ends; a new end state needs its line there and in `recent`, which counts the failures.
- A run The Office's own stop ends stays `running` in the database: `cutRunning` ends it at the next start, before any new one.
- Whether a version waits is decided in one place, `putInUseOrWaiting`; only `useReviewed` (a users-alone route) and `giveAsPerson` put one that waits in use. `waits_for` keeps the reasons, but "asks for more" is worked out each time, from `countedFor`: what the version's own makers gave doesn't count.
- The data's format is the shape the values have, not the version in use's `dataFormat`: they differ until the version converts it, and calls are refused with `convert-first` meanwhile.
- No row in `shelf_tool_folders`: one is made on the next occasion. A gone one (`isGone`, never `locate`) keeps its row until `makeAnew`.
- Making, renaming and moving a folder run under `ToolFolders.holding`, a write through `FolderWriteGate`; making, renaming, setting the tools' folder and starting a move under `choosing`.
- A row's landing without `moving` is a rename's.
- Folder work on an event runs detached: its publisher may hold a lock of Files.
- A failed query's error holds its parameters, a secret's value among them: `stored-secrets.ts` drops them.
- Of Files' refusals only `KeptPathRefused`'s words go to a tool.
- A new field of `tool.json`, call of `office.js` or limit goes into the guide (`words-for-agents.ts`) in the same change.

## Spec links

- [2.19 Tool shelf](../../../../../docs/spec/2.19-tool-shelf.md)
- [2.19.1 What a tool's access lets it do](../../../../../docs/spec/2.19.1-tool-access.md)
- [5.3 Tool shelf is its own module](../../../../../docs/spec/5.3-modules.md#tool-shelf-is-its-own-module)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

UnisolatedBackgroundContainers, ScriptedInternet, TelemetryOfficeStats, OfficeStatsRegistry, ToolCreates, WaitingRequest, ToolQuestions, WaitingToolQuestion, ToolRequests, WaitingToolRequest, ToolRuns, ToolScheduleClock, ShelfTools, ShelfToolBackgroundStopped, ShelfToolChanged, ShelfToolCreateLimitReached, ShelfToolNotified, ShelfToolRecordChanged, ShelfToolTokenLimitRaised, ShelfToolTokenLimitReached, FAILED_RUNS_IN_A_ROW, RUNS_AN_HOUR, CREATES_AN_HOUR, NotificationOpens, BackgroundContainers, RunningTool, Internet, ShelfToolsModule

## Domain events

- `domain/shelf-tool-events.ts`: ShelfToolChanged, ShelfToolDataChanged, ShelfToolRecordChanged, ShelfToolCreateLimitReached, ShelfToolNotified, ShelfToolTold, ShelfToolRequestAnswered, ShelfToolQuestionAnswered, ShelfToolTokenLimitReached, ShelfToolTokenLimitRaised, ShelfToolBackgroundStopped, ShelfToolFoldersChanged

## HTTP routes (under `/api`)

- `POST /shelf-tools/:toolId/calls`: ShelfToolCallsController.answer
- `PUT /shelf-tools/:toolId/access`: ShelfToolDataController.giveAccess
- `PUT /shelf-tools/:toolId/projects`: ShelfToolDataController.setProjects
- `PUT /shelf-tools/:toolId/installed-apps`: ShelfToolDataController.setInstalledApps
- `PUT /shelf-tools/:toolId/people`: ShelfToolDataController.setPeople
- `PUT /shelf-tools/:toolId/token-limit`: ShelfToolDataController.setTokenLimit
- `PUT /shelf-tools/:toolId/sites`: ShelfToolDataController.setSites
- `PUT /shelf-tools/:toolId/secrets`: ShelfToolDataController.setSecret
- `DELETE /shelf-tools/:toolId/secrets`: ShelfToolDataController.removeSecret
- `PUT /shelf-tools/:toolId/schedule`: ShelfToolDataController.setSchedule
- `GET /shelf-tools/:toolId/data`: ShelfToolDataController.read
- `GET /shelf-tools/:toolId/data/values`: ShelfToolDataController.download
- `GET /shelf-tools/:toolId/data/copies/:copyId/values`: ShelfToolDataController.downloadCopy
- `DELETE /shelf-tools/:toolId/data`: ShelfToolDataController.clear
- `POST /shelf-tools/:toolId/data/copies/:copyId/bring-back`: ShelfToolDataController.bringBack
- `POST /shelf-tools/:toolId/versions/:version/use-reviewed`: ShelfToolDataController.useReviewed
- `POST /shelf-tools/:toolId/versions/:version/keep-unused`: ShelfToolDataController.keepUnused
- `GET /shelf-tools/:toolId/files`: ShelfToolFilesController.read
- `GET /shelf-tools/:toolId/files/entry`: ShelfToolFilesController.entry
- `POST /shelf-tools/:toolId/folder`: ShelfToolFilesController.makeFolder
- `GET /shelf-tools/:toolId/record`: ShelfToolRecordController.read
- `GET /shelf-tools/:toolId/runs/:runId`: ShelfToolRecordController.readRun
- `GET /shelf-tools/:toolId/refused-sites`: ShelfToolRecordController.readRefusedSites
- `GET /shelf-tools/:toolId/requests`: ShelfToolRecordController.requests
- `GET /shelf-tools/:toolId/tokens-today`: ShelfToolRecordController.tokensToday
- `POST /shelf-tools/:toolId/creates/:createId/answer`: ShelfToolRecordController.answer
- `POST /shelf-tools/:toolId/questions/:questionId/answer`: ShelfToolRecordController.answerQuestion
- `POST /shelf-tools/:toolId/work-changes/:changeId/answer`: ShelfToolRecordController.answerWorkChange
- `GET /shelf-tools-folder`: ShelfToolsFolderController.read
- `GET /shelf-tools-folder/marks`: ShelfToolsFolderController.marks
- `PUT /shelf-tools-folder`: ShelfToolsFolderController.choose
- `POST /shelf-tools-folder/move-the-rest`: ShelfToolsFolderController.moveTheRest
- `POST /shelf-tools-folder/cancel-move`: ShelfToolsFolderController.cancelMove
- `POST /shelf-tools-folder/leftovers/:leftoverId/remove`: ShelfToolsFolderController.removeLeftover
- `GET /shelf-tools`: ShelfToolsController.list
- `GET /installed-apps/:appId/shelf-tools`: ShelfToolsController.readingApp
- `GET /shelf-tools-people`: ShelfToolsController.people
- `GET /shelf-tools/:toolId`: ShelfToolsController.read
- `GET /shelf-tools/:toolId/versions/:version/files`: ShelfToolsController.files
- `GET /shelf-tools/:toolId/versions/:version/file`: ShelfToolsController.file
- `POST /shelf-tools/:toolId/switch-on`: ShelfToolsController.switchOn
- `POST /shelf-tools/:toolId/background/start-again`: ShelfToolsController.startBackgroundAgain
- `POST /shelf-tools/:toolId/page-passes`: ShelfToolsController.open
- `DELETE /shelf-tools/:toolId/page-passes/:pass`: ShelfToolsController.close
- `GET /removed-shelf-tools`: ShelfToolsController.removed
- `DELETE /removed-shelf-tools/:toolId`: ShelfToolsController.deleteForGood

## Tables

- `adapters/postgres/shelf-tools.schema.ts`: shelf_tools, shelf_tool_versions, shelf_tool_access_given, shelf_tool_file_contents, shelf_tool_files, shelf_tool_values, shelf_tool_secrets, shelf_tool_data_copies, shelf_tool_copy_values, shelf_tool_creates, shelf_tool_work_changes, shelf_tool_questions, shelf_tool_started_tasks, shelf_tool_day_use, shelf_tool_thread_counts, shelf_tool_refused_sites, shelf_tool_secret_uses, shelf_tool_runs, shelf_tool_events, shelf_tool_folders, shelf_tool_folder_leftovers, shelf_tool_file_changes, shelf_tool_notifications

## Files

### ./

- `shelf-tools.fixtures.ts`: CTO_CHAT, EVERYWHERE, A_USER, inProjects, pickedForAll, UNASKED_SESSION, CtosSession, CtosChat, SwitchedTabs, EchoingInternet, RECORDS, aTaskRecord, RecordedStats, officeRecords, RecordedRepositories, THREADS, RecordedThreads, MESSAGES, ATTACHMENTS, RecordedAttachments, INSTALLED_APPS, RecordedInstalledApps, RecordedPeople, RecordedQueue, TOOL_QUESTIONS_PROVIDERS, TOOL_SECRETS_PROVIDERS, officeRecordStandIns, RecordedCreates, RecordedWorkChanges, ScriptedRun, ScriptedContainers, untilStopped, SwitchedAlarm, shelfToolStandIns
- `shelf-tools.module.ts`: ShelfToolsModuleOptions, ShelfToolsModule
- `tool-files.fixtures.ts`: NAS, CLOUD, NAS_TOOLS, CLOUD_TOOLS, FilesInMemory, ChosenToolsFolder, toolFilesProviders

### adapters/containers/

- `background-runner.ts`: officeClock, BOOTSTRAP, startMessage, RunnerMessage, runnerMessage, placeIn
- `docker-background-containers.ts`: BACKGROUND_IMAGE, BACKGROUND_RUN_LABEL, OfficeLabels, containerArguments, DockerBackgroundContainers
- `runner-conversation.fixtures.ts`: NodeRun, runInNode
- `runner-conversation.ts`: RunLimits, RUN_LIMITS, converse
- `unisolated-background-containers.ts`: UnisolatedBackgroundContainers
- Tests: docker-background-containers-runtime.test.ts, docker-background-containers.test.ts, example-tools-in-background.test.ts, runner-conversation.test.ts

### adapters/conversations/

- `conversations-office-people.ts`: ConversationsOfficePeople
- `conversations-office-threads.ts`: ConversationsOfficeThreads
- `conversations-session-makers.ts`: ConversationsSessionMakers
- `conversations-tool-threads.ts`: ConversationsToolThreads
- `shelf-tool-mentions.ts`: ShelfToolMentions
- `tool-question-events.ts`: ToolQuestionEvents, sourceOf

### adapters/files/

- `folder-example-tools.ts`: FolderExampleTools
- `folder-office-fonts.ts`: FolderOfficeFonts

### adapters/files-spaces/

- `files-refusals.ts`: CalledPaths, forTool, forUser, reasonsOf
- `files-spaces-events.ts`: FilesSpacesEvents
- `files-spaces-tool-file-store.ts`: FilesSpacesToolFileStore
- `files-spaces-tools-folder-setting.ts`: FilesSpacesToolsFolderSetting
- Tests: files-refusals.test.ts

### adapters/github/

- `github-office-repositories.ts`: GitHubOfficeRepositories
- Tests: github-office-repositories.test.ts

### adapters/http/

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

### adapters/installed-apps/

- `installed-apps-office-installed-apps.ts`: InstalledAppsOfficeInstalledApps

### adapters/internet/

- `answer-body.ts`: AnswerBody, readAnswerBody
- `node-internet.ts`: NodeInternetOptions, NodeInternet
- `outgoing-request.ts`: OutgoingRequest, outgoingRequest, redirectedRequest, headersToSend
- `scripted-internet.ts`: ScriptedAnswer, ScriptedInternet
- `workstation-networks.ts`: WorkstationSources, readWorkstationNetworks
- Tests: node-internet-secrets.test.ts, node-internet.test.ts, workstation-networks.test.ts

### adapters/office-actions/

- `shelf-tool-office-actions.ts`: ShelfToolOfficeActions

### adapters/office-tools/

- `guide-code.ts`: GUIDE_CODE, codeWords
- `shelf-tool-access-tool.ts`: ShelfToolAccessTool
- `shelf-tool-making-tools.ts`: ShelfToolMakingTools
- `shelf-tool-reading-tools.ts`: ShelfToolReadingTools
- `tool-answers.ts`: postVersion, answered
- `words-for-agents.ts`: toolLine, versionStateWords, toolWords, accessNowWords, fileWords, recordWords, runWords, guideWords
- Tests: words-for-agents.test.ts

### adapters/page-bridge/

- `page-bridge-operated-tabs.ts`: PageBridgeOperatedTabs

### adapters/postgres/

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

### adapters/projects/

- `projects-office-projects.ts`: ProjectsOfficeProjects

### adapters/telemetry/

- `telemetry-office-stats.ts`: TelemetryOfficeStats
- Tests: telemetry-office-stats.test.ts

### adapters/websocket/

- `shelf-tool-web-events.ts`: ShelfToolWebEvents

### adapters/wire/

- `tool-call-wire.ts`: checkedCall, onTheWire
- Tests: tool-call-wire.test.ts

### adapters/work/

- `work-office-alarm.ts`: WorkOfficeAlarm
- `work-office-attachments.ts`: WorkOfficeAttachments
- `work-office-creates.ts`: WorkOfficeCreates
- `work-office-queue.ts`: WorkOfficeQueue
- `work-office-work-changes.ts`: WorkOfficeWorkChanges
- `work-office-work.ts`: WorkOfficeWork
- `work-tool-events.ts`: WorkToolEvents
- Tests: work-office-work-changes.test.ts, work-office-work.test.ts, work-tool-events.test.ts

### application/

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

### domain/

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

### ports/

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
