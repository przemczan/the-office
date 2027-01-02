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

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: AppsForAgents, InstalledAppRepository, InstalledAppsModule, ScriptedServerConnections, ServerConnections
- `apps/service/src/modules/shelf-tools`: AppNotReadable, InstalledAppsForTools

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

[FILES.md](FILES.md) lists every file with what it exports.
