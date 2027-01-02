# Files of `apps/service/src/modules/installed-apps`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `installed-apps.fixtures.ts`: OneProject, SwitchedAlarm, KeysInMemory, ChatsWithDevops, DwightsSessions, installedAppStandIns
- `installed-apps.module.ts`: InstalledAppsModuleOptions, InstalledAppsModule

## adapters/conversations/

- `conversations-agent-sessions.ts`: ConversationsAgentSessions
- `conversations-command-chat-threads.ts`: ConversationsCommandChatThreads
- `denied-calls.ts`: DeniedCalls
- `installed-app-database-answer-mask.ts`: InstalledAppDatabaseAnswerMask
- `installed-app-mentions.ts`: InstalledAppMentions
- Tests: installed-app-mentions.test.ts

## adapters/http/

- `installed-app-refusals.filter.ts`: InstalledAppRefusalsFilter
- `installed-app-responses.ts`: ReachedBy, toInstalledAppSummary, toInstalledApp, toRemovedInstalledApp, toStatusReading, toRecordEntry, toRunWithOutput, toNewestReading
- `installed-apps.controller.ts`: InstalledAppsController
- `server-refusals.filter.ts`: ServerRefusalsFilter
- `server-responses.ts`: toServerResponse
- `servers.controller.ts`: ServersController
- Tests: installed-app-changes.test.ts, installed-apps.controller.test.ts, servers.controller.test.ts

## adapters/office-tools/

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

## adapters/postgres/

- `installed-apps.schema.ts`: StoredConfirmedHostKey, servers, StoredKey, StoredSetupCheck, StoredStatus, StoredStatusFailure, StoredRunningChange, installedApps, installedAppRecordEntries, installedAppCommandChats
- `postgres-command-chat-repository.ts`: PostgresCommandChatRepository
- `postgres-errors.ts`: isUniqueViolation
- `postgres-installed-app-repository.ts`: PostgresInstalledAppRepository
- `postgres-server-repository.ts`: PostgresServerRepository

## adapters/projects/

- `projects-installed-app-projects.ts`: ProjectsInstalledAppProjects

## adapters/ssh/

- `guard-connection.ts`: sshArguments, RunSsh, askGuard, GuardAnswer, failureIn
- `scripted-server-connections.ts`: ScriptedServerConnections
- `server-key-files.ts`: ServerKeyFiles, serverKeyFiles
- `ssh-keygen-server-keys.ts`: SshKeygenServerKeys
- `ssh-server-connections.ts`: SshServerConnections, hostKeysIn
- Tests: guard-connection.test.ts, ssh-keygen-server-keys.test.ts, ssh-server-connections.test.ts

## adapters/websocket/

- `installed-app-web-events.ts`: InstalledAppWebEvents
- `server-web-events.ts`: ServerWebEvents

## adapters/work/

- `work-fire-alarm.ts`: WorkFireAlarm

## application/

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

## domain/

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

## domain/setup-scripts/

- `fake-server.fixtures.ts`: Ran, Answered, Connection, scriptOf, FakeServer
- `full-access-block.ts`: FullAccessSetup, fullAccessBlock
- `guard-scripts.ts`: SETUP_VERSION, FULL_ACCESS_SETUP_VERSION, guardScript, fullAccessGuardScript, fullAccessRunScript, runScript, changeScript, keepScript, operationScript
- `removal-block.ts`: removalBlock
- `setup-block.ts`: ServerSetup, setupBlock
- `setup-parts.ts`: BANG_LINES, FILE_FUNCTIONS, writeScript, sudoersFunction, accountFunctions, SSH_SERVER_FUNCTIONS, setUpFunction
- `shell-text.ts`: quoted, nameInComment, pasteableBlock, ServerPlaces, SERVER_PLACES, placesOf, ACCOUNT_COMMENT, openingLines, runsLine

## ports/

- `agent-sessions.ts`: PersonAuthor, AgentSessions
- `command-chats.ts`: CommandChatRepository, CommandChatThreads
- `installed-app-projects.ts`: InstalledAppProjects
- `installed-app-repository.ts`: InstalledAppRemoval, InstalledAppRepository
- `office-fire-alarm.ts`: OfficeFireAlarm
- `server-connections.ts`: GuardTarget, GuardQuestion, ConnectionOptions, AskOptions, ServerConnections
- `server-keys.ts`: KeyOf, ServerKeys
- `server-repository.ts`: ServerRepository
