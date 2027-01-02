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

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: BackgroundContainers, Internet, OfficeStatsRegistry, ScriptedInternet, ShelfTools, ShelfToolsModule, TelemetryOfficeStats, ToolRequests, ToolRuns, ToolScheduleClock, UnisolatedBackgroundContainers
- `apps/service/src/modules/activity`: ShelfToolRecordChanged
- `apps/service/src/modules/notifications`: CREATES_AN_HOUR, FAILED_RUNS_IN_A_ROW, RUNS_AN_HOUR, ShelfToolBackgroundStopped, ShelfToolChanged, ShelfToolCreateLimitReached, ShelfToolNotified, ShelfToolRecordChanged, ShelfToolTokenLimitRaised, ShelfToolTokenLimitReached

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

[FILES.md](FILES.md) lists every file with what it exports.
