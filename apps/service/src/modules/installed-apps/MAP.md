# Installed apps: module map

## Owns

- The Servers (`Servers` on `servers`): the Office-wide list, each one's confirmed host key, the host key that waits for the user, and its connection test.
- `domain/server.ts` judges every answer: the state is derived (`serverState`), never stored.
- The Installed apps (`InstalledApps`): settings, Notes, Texts to hide, key and record; `InstalledAppReadings` runs the setup check, Status and Logs; `InstalledAppChanges` runs Restart, Back up and Update.
- Full access: `FullAccessSwitch` turns it on, off and checks it (the user's alone); `AnyCommands` runs one command for `run_command_on_server`.
- What goes on a Server: `domain/server-setup.ts` writes the setup and removal commands, `domain/setup-scripts/` the guard and what runs a command there.
- The chats that propose an app's commands (`CommandChats` on `installed_app_command_chats`) and the Office tool `propose_installed_app_commands`.
- What the Tool shelf reads (`InstalledAppsForTools`, exported): the apps and their Status and Logs with nothing of a Server. What a tool may read is Tool shelf's to check, never this module's.
- What Agents may do: each app's settings (`domain/permissions.ts`), what a call is ruled on (`domain/agent-calls.ts`), and the Office tools in `adapters/office-tools/`. The levels are the contracts' (`installed-app-levels.ts`), never stored.

## Talks to

- The platform's `external-calls`: records reading host keys, the connection check, Status and Logs. Restart, Back up, Update and Agents' commands are never recorded (`GuardQuestion`), and an app command's own exit code is an answer.
- `ServerConnections`, the one port that touches a Server; `SshServerConnections` alone connects: a connection test signs in nowhere, and `ask` signs in as an app's account to its guard.
- From Office-identity only `hostKeyOf` and its type, of the domain entry: never its keys, folder, port or known hosts.
- Projects (a Project's name, its Secret variables' mask) and Work (the fire alarm, and its ASAP).
- Conversations (the chat Thread, which Thread a session is in, its stop; `InstalledAppMentions` registers itself in `ServerMentionRegistry`), People (who onboards Projects, a person's name) and the Engine's `OfficeToolRegistry`.

## Traps

- A connection test runs before the Server is saved, so a Server always has one; its answer is kept only while the Server is still at the place tested (`testServer`).
- An Unreachable Server keeps the host key that waits: silence proves nothing. Whatever connects later must refuse while `hostKeyToConfirm` is set or none is confirmed, not only by `serverState`.
- A Server has no key of its own. The Installed apps' keys go to `<office-data>/server-keys/`, already refused to sessions (`session-office-rules.ts`) and workstation commands and made owner-only as the service starts (`OwnerOnlyOfficeData`).
- Agents see a Server's name only: `servers` is one of `query_database`'s excluded tables (Conversations' `database-reading-rules.ts`), as a table of the Installed apps holding more than that must be. Decisions and Proposals keep commands whole, so `InstalledAppDatabaseAnswerMask` hides them in its answers.
- With `OFFICE_TEST_INSTANCE` on, every test answers Unreachable with the refusal's words, and nothing connects.
- `CONNECTION_TEST_AGE_MS` is the 5 minutes of 2.18 › When status is read.
- Of `propose_installed_app_commands` only `check` sees the session (`draft` and `applyFor` don't), so every Thread but the app's own chat is refused there. Its Authority row takes Proposal or Never alone, so the call never runs.
- An Agent's call is ruled in Conversations' `OfficeToolRulings`: `check` refuses what is Off, `approvalOf` says when the app itself asks the user, and the run refuses a call whose `ruledOn` changed since (`refuseIfRuledOtherwise`).
- A Shelf tool's entry is stored with `by` as The Office and the tool in the column `tool`, since the release before can't read another author. `readForTool` answers the tool's last entry for 5 minutes, so its output stays past other readers' runs (`forgetEarlierOutputs`).
- Every text a tool reads goes through `textForTools` or `reasonForTools`, which hide the Server's address even where it is its name.
- Every text an Agent reads goes through `textForAgents`, and every reason of a failure through `reasonForAgents`; approval cards and Proposals alone show a command as it is, to the user.
- `NotesRead` and the waits of `runToItsEnd` are in memory: after a restart a session is shown the Notes again.
- The fingerprint is worked out twice, by `fingerprintOf` and by the guard from its files: change one with the other, and raise `SETUP_VERSION` whenever a script on the Server changes.
- A change's run on the Server is found by its id (`<runs>/<operation>/<id>.output`, then `.exit`). Root writes only in folders of root's there; keep it so, or the account could have root write through a link.
- The change running now is kept with the app (`running_change`), its entry in the record from the click on. One loop per app follows it (`goOn`): only the start sends the operation, every later try sends `follow`, and only `startOnServer` before `askedAt` may say nothing ran.
- An entry is written over only while its `ending` is null. While a change runs only whole lines of its output are kept, and no event tells of them: the page polls the open run.
- A command with Full access runs inside its connection, so whatever ends that leaves it Not known: `AnyCommands` holds the running ones in memory, and a start ends those the record still has running.
- An output is masked whole before it is cut or kept; a look cut off never replaces the last that ended.

## Spec

- [2.18 Servers and Installed apps](../../../../../docs/spec/2.18-installed-apps.md), [5.3 Installed apps is its own module](../../../../../docs/spec/5.3-modules.md#installed-apps-is-its-own-module), [screens/servers.md](../../../../../docs/spec/screens/servers.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

InstalledAppsModule, ScriptedServerConnections, InstalledAppRepository, ServerConnections, AppsForAgents, AppForPerson, AppNotReadable, InstalledAppsForTools, AppForTools, ReadingForTool, StatusForTool

## Domain events

- `domain/installed-app-events.ts`: InstalledAppChanged
- `domain/server-events.ts`: ServerAdded, ServerChanged, ServerRemoved

## HTTP routes (under `/api`)

- `GET /installed-apps`: InstalledAppsController.listEverywhere
- `GET /projects/:projectId/installed-apps`: InstalledAppsController.list
- `POST /projects/:projectId/installed-apps`: InstalledAppsController.add
- `GET /installed-apps/:id`: InstalledAppsController.read
- `PUT /installed-apps/:id`: InstalledAppsController.change
- `DELETE /installed-apps/:id`: InstalledAppsController.remove
- `PUT /installed-apps/:id/commands/:operation`: InstalledAppsController.changeCommand
- `POST /installed-apps/:id/commands-chat`: InstalledAppsController.openCommandsChat
- `POST /installed-apps/:id/status-field-trials`: InstalledAppsController.tryStatusFields
- `PUT /installed-apps/:id/notes`: InstalledAppsController.changeNotes
- `PUT /installed-apps/:id/permissions`: InstalledAppsController.changePermissions
- `POST /installed-apps/:id/full-access/check`: InstalledAppsController.checkFullAccess
- `DELETE /installed-apps/:id/full-access`: InstalledAppsController.turnOffFullAccess
- `POST /installed-apps/:id/texts-to-hide`: InstalledAppsController.addTextToHide
- `DELETE /installed-apps/:id/texts-to-hide/:textId`: InstalledAppsController.removeTextToHide
- `POST /installed-apps/:id/key`: InstalledAppsController.replaceKey
- `POST /installed-apps/:id/setup-check`: InstalledAppsController.checkSetup
- `GET /installed-apps/:id/readings/:operation`: InstalledAppsController.newestReading
- `POST /installed-apps/:id/readings/:operation`: InstalledAppsController.readOnServer
- `POST /installed-apps/:id/changes/:operation`: InstalledAppsController.startChange
- `GET /installed-apps/:id/record`: InstalledAppsController.record
- `GET /installed-apps/:id/record/:entryId`: InstalledAppsController.run
- `GET /servers`: ServersController.list
- `POST /servers/connection-tests`: ServersController.testStale
- `POST /servers`: ServersController.add
- `PUT /servers/:id`: ServersController.change
- `POST /servers/:id/host-key-confirmation`: ServersController.confirmHostKey
- `POST /servers/:id/connection-test`: ServersController.test
- `DELETE /servers/:id`: ServersController.remove

## Tables

- `adapters/postgres/installed-apps.schema.ts`: servers, installed_apps, installed_app_record_entries, installed_app_command_chats

## Files

### ./

- `installed-apps.fixtures.ts`: OneProject, SwitchedAlarm, KeysInMemory, ChatsWithDevops, DwightsSessions, installedAppStandIns
- `installed-apps.module.ts`: InstalledAppsModuleOptions, InstalledAppsModule

### adapters/conversations/

- `conversations-agent-sessions.ts`: ConversationsAgentSessions
- `conversations-command-chat-threads.ts`: ConversationsCommandChatThreads
- `denied-calls.ts`: DeniedCalls
- `installed-app-database-answer-mask.ts`: InstalledAppDatabaseAnswerMask
- `installed-app-mentions.ts`: InstalledAppMentions
- Tests: installed-app-mentions.test.ts

### adapters/http/

- `installed-app-refusals.filter.ts`: InstalledAppRefusalsFilter
- `installed-app-responses.ts`: ReachedBy, toInstalledAppSummary, toInstalledApp, toRemovedInstalledApp, toStatusReading, toRecordEntry, toRunWithOutput, toNewestReading
- `installed-apps.controller.ts`: InstalledAppsController
- `server-refusals.filter.ts`: ServerRefusalsFilter
- `server-responses.ts`: toServerResponse
- `servers.controller.ts`: ServersController
- Tests: installed-app-changes.test.ts, installed-apps.controller.test.ts, servers.controller.test.ts

### adapters/office-tools/

- `apps-for-agents.ts`: SeenApp, AppForPerson, AppsForAgents, groupOf
- `calls-on-apps.ts`: CallsOnApps
- `command-on-server-tool.ts`: RUN_COMMAND_ON_SERVER_TOOL, commandIn, CommandOnServerTool
- `installed-app-notes-tool.ts`: InstalledAppNotesTool
- `installed-app-office-tools.ts`: InstalledAppOfficeTools
- `installed-app-operation-tools.ts`: operationOfTool, InstalledAppOperationTools
- `installed-app-reading-tools.ts`: InstalledAppReadingTools
- `tool-answers.ts`: answer, refusal, isRefusal, wordsOfRefusal
- `words-for-agents.ts`: NOTES_ALLOW_NOTHING, FULL_ACCESS_WAITS, ANY_COMMAND_PLACE, commandFact, placeWords, statusWords, commandsWords, notesWords, entryWords, runWords
- Tests: command-on-server-tool.test.ts, installed-app-office-tools.test.ts, installed-app-operation-tools.test.ts

### adapters/postgres/

- `installed-apps.schema.ts`: StoredConfirmedHostKey, servers, StoredKey, StoredSetupCheck, StoredStatus, StoredStatusFailure, StoredRunningChange, installedApps, installedAppRecordEntries, installedAppCommandChats
- `postgres-command-chat-repository.ts`: PostgresCommandChatRepository
- `postgres-errors.ts`: isUniqueViolation
- `postgres-installed-app-repository.ts`: PostgresInstalledAppRepository
- `postgres-server-repository.ts`: PostgresServerRepository

### adapters/projects/

- `projects-installed-app-projects.ts`: ProjectsInstalledAppProjects

### adapters/ssh/

- `guard-connection.ts`: sshArguments, RunSsh, askGuard, GuardAnswer, failureIn
- `scripted-server-connections.ts`: ScriptedServerConnections
- `server-key-files.ts`: ServerKeyFiles, serverKeyFiles
- `ssh-keygen-server-keys.ts`: SshKeygenServerKeys
- `ssh-server-connections.ts`: SshServerConnections, hostKeysIn
- Tests: guard-connection.test.ts, ssh-keygen-server-keys.test.ts, ssh-server-connections.test.ts

### adapters/websocket/

- `installed-app-web-events.ts`: InstalledAppWebEvents
- `server-web-events.ts`: ServerWebEvents

### adapters/work/

- `work-fire-alarm.ts`: WorkFireAlarm

### application/

- `any-commands.ts`: AnyCommands
- `command-chats.ts`: CommandsChat, CommandChats
- `full-access-switch.ts`: FullAccessSwitch
- `installed-app-changes.ts`: InstalledAppChanges
- `installed-app-readings.ts`: InstalledAppReadings
- `installed-apps-for-tools.ts`: AppForTools, ReadingForTool, StatusForTool, AppNotReadable, InstalledAppsForTools
- `installed-apps.ts`: AppOnServer, FullAccessNeighbour, NotesHeld, InstalledApps
- `latest-at-most.ts`: LatestAtMost
- `notes-read.ts`: NotesRead
- `server-questions.ts`: TrustedApp, QuestionOptions, SetupChecked, ServerQuestions
- `servers.ts`: TEST_INSTANCE_CONNECTS_NOWHERE, Servers

### domain/

- `agent-calls.ts`: AgentCall, RunAsked, askedByUser, skipsProductionBackup, needsTheUser, ruledOn, backsUpFirstForAgents, refuseIfRuledOtherwise, RefusedCall, refusedCall
- `agents-text.ts`: textForAgents, textForTools, reasonForAgents, reasonForTools
- `any-command.ts`: CommandAsked, MAY_STILL_RUN, FULL_ACCESS_NOT_ON_SERVER, isOneVisibleLine, commandRuledOn, startCommand, commandCheckFailure, commandResultOf, endCommand
- `commands-chat.ts`: PROPOSE_COMMANDS_TOOL, commandsChatTitle, commandsChatDraft
- `full-access.ts`: FullAccess, FullAccessState, FULL_ACCESS_STATE_LABELS, fullAccessStateOf, allowsAnyCommand, FullAccessConfirmation, refuseUnconfirmed, withFullAccessCheck
- `guard-answers.ts`: GuardExchange, Answered, GUARD_WORD, SetupAnswer, setupAnswerIn, RunAnswer, runAnswerIn, hasStarted
- `installed-app-events.ts`: InstalledAppChanged
- `installed-app-refused.ts`: InstalledAppRefused, InstalledAppNotFound, ProjectNotFound, appNameTaken
- `installed-app.ts`: InstalledAppMark, MARK_LABELS, AppKey, SetupCheck, Notes, InstalledApp, RemovedInstalledApp, SetupState, InstalledAppChange, ChangeMade, CommandChanges, NewInstalledApp, addInstalledApp, renameOrMark, changeCommands, commandSettings, commandSettingLabel, changeNotes, changePermissions, fullAccessChecked, addTextToHide, removeTextToHide, replaceKey, removalEntries, withSetupCheck, setupStateOf, isOnServer, Setting
- `look.ts`: Look, KeptLook, DID_NOT_FINISH, setupCheckIn, exchangeFailure, setupFailure, lookResultOf, keepLook
- `operations.ts`: OPERATIONS, Operation, LookOperation, CHANGE_OPERATIONS, ChangeOperation, isChange, OPERATION_LABELS, RUN_KINDS, RunKind, RUN_LABELS, RunAs, OperationCommand, Commands, fingerprintOf, sameCommand, commandWords, timeLimitWords
- `output-masking.ts`: TextToHide, OUTPUT_KEPT_BYTES, printable, hideTexts, withoutStartOfText, hideSecretLookalikes, lineWithSecret, newestPart
- `permissions.ts`: AgentPermission, AGENT_PERMISSION_LABELS, Permissions, permissionFor, isSeenByAgents
- `proposed-commands.ts`: ProposedCommand, ProposedCommands, ProposedSetting, changesOf, proposedSettings, replacedBy
- `record.ts`: ReadingTool, RecordAuthor, authorName, Approver, RunEnding, OperationEntry, SettingEntry, RecordEntry, NewestReading, RecordShows, ListedEntry, LOOKS_KEPT_MS, OUTPUT_KEPT_MS, questionHintFor
- `run-result.ts`: RunResult, KeptOutput, didNotStart, endedWith, keptOutput, keptOutputSoFar
- `running-change.ts`: RunningChange, ConnectionLost, UpdateAfter, ChangeAsked, startChange, busyWords, followedUntil, askingServer, withOutputSoFar, withConnectionLost, ChangeOutcome, outcomeOfStart, outcomeOfFollowing, lostForGood, endChange, endOnRemoval
- `server-events.ts`: ServerAdded, ServerChanged, ServerRemoved
- `server-refused.ts`: ServerRefused, ServerNotFound, nameTaken, appsOnServer
- `server-setup.ts`: accountFor, setupCommandFor, fullAccessAccountFor, fullAccessCommandFor, removalCommandFor, FULL_ACCESS_SETUP_VERSION, SETUP_VERSION, FullAccessSetup, ServerSetup
- `server.fixtures.ts`: ED25519_KEY, ANOTHER_ED25519_KEY, RSA_KEY
- `server.ts`: UserMention, ServerPlace, ConfirmedHostKey, Server, ServerGiven, ServerState, ServerAnswer, TestedServer, ServerChange, SERVER_STATE_LABELS, serverState, isAt, nameKey, addServer, changeServer, testServer, confirmHostKey, removeServer, HostKey
- `status-reading.ts`: StatusFields, FIRST_STATUS_FIELDS, Health, StatusReading, readStatus
- Tests: agent-calls.test.ts, full-access-setup.test.ts, guard-answers.test.ts, output-masking.test.ts, server-setup.test.ts, server.test.ts, status-reading.test.ts

### domain/setup-scripts/

- `fake-server.fixtures.ts`: Ran, Answered, Connection, scriptOf, FakeServer
- `full-access-block.ts`: FullAccessSetup, fullAccessBlock
- `guard-scripts.ts`: SETUP_VERSION, FULL_ACCESS_SETUP_VERSION, guardScript, fullAccessGuardScript, fullAccessRunScript, runScript, changeScript, keepScript, operationScript
- `removal-block.ts`: removalBlock
- `setup-block.ts`: ServerSetup, setupBlock
- `setup-parts.ts`: BANG_LINES, FILE_FUNCTIONS, writeScript, sudoersFunction, accountFunctions, SSH_SERVER_FUNCTIONS, setUpFunction
- `shell-text.ts`: quoted, nameInComment, pasteableBlock, ServerPlaces, SERVER_PLACES, placesOf, ACCOUNT_COMMENT, openingLines, runsLine

### ports/

- `agent-sessions.ts`: PersonAuthor, AgentSessions
- `command-chats.ts`: CommandChatRepository, CommandChatThreads
- `installed-app-projects.ts`: InstalledAppProjects
- `installed-app-repository.ts`: InstalledAppRemoval, InstalledAppRepository
- `office-fire-alarm.ts`: OfficeFireAlarm
- `server-connections.ts`: GuardTarget, GuardQuestion, ConnectionOptions, AskOptions, ServerConnections
- `server-keys.ts`: KeyOf, ServerKeys
- `server-repository.ts`: ServerRepository
