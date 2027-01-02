# Devices: module map

## Owns

- Connected devices (`connected_devices`, `ConnectedDevices`): the record and its states (Connecting, Connected, Waiting, Disconnected), held by exactly one of a Task, an Action run or a test instance (`connected_devices_one_holder`).
- Connect, pair over wireless debugging (`WirelessDevices`), disconnect, the relay socket per device (`DEVICE_RELAY_PATH_PATTERN`, `DeviceRelayLink` behind `RelayLink`), the Office device helper's use, the sweep.
- Project devices (`project_devices`, `ProjectDevices`): add, pair (in a pairing environment), lend to a Task, hold for a run, give back; state words for `list_projects` (`ProjectDeviceLines`).
- Android emulators (`android_emulators`, `TaskEmulators` with the `AndroidEmulators` port): one per Task, put in line, started clean at its turn, handed to `ConnectedDevices.emulatorBooted`, ended once unused, wiped as its record ends, swept from `office.ts`. The start behind its guard is `adapters/android-emulator/`.
- An emulator's screen (`EmulatorScreens`, `EMULATOR_SCREEN_PATH_PATTERN`): one stream however many watch, none while nobody does. `EmulatorScreenLink` keeps one message on its way to each browser, so a slow one skips to the newest picture.
- The line for one (`EmulatorLine`): who waits, in which place and for what, read from the open records each time; the rule is `domain/emulator-turns.ts`. `OpenDevices` is what Activity reads.
- Android emulators at once and their Idle time (`android_emulator_settings`, `AndroidEmulatorLimits`), with the Office action `set_android_emulator_settings`.
- Office actions `start_android_emulator` and `shut_down_android_emulator` (`AndroidEmulatorOfficeActions`), offered in a Stage alone: an Agent's start waits (`AwaitedEmulators`), the user's answers at once.
- Tools `take_emulator_screenshot` and `record_emulator_screen` (`AndroidEmulatorScreenTools`, `EmulatorCaptures`), hand-written as no user takes one; saved in the Task's screenshots folder (`ScreenCaptureFiles`).
- Office action `lend_project_device` (`adapters/office-actions/device-office-actions.ts`).

## Talks to

- Work: `DeviceTasks`→`TaskService`, `OfficeFireAlarm`, `TaskConnectedDevices`, `TaskStateChanged`. Run environments: `RunEnvironments.attach`, `RunEnvironmentStarted`/`Stopped`/`Removed`, `PairingEnvironments`. Projects: `RunEnvironmentStart`, `PairingDefinitionExports`, `ProjectDeviceLines`, `ProjectDeviceFeature`, `ProjectRunEnvironmentChanged`, `ProjectFeaturesChanged`.
- Projects' `ProjectService` for a Project's Android version, and `InstalledAndroidVersions`, which Devices tells the versions installed. Work's `AlarmSounded` and `AllClearGiven` give the turns again.
- Conversations' `SessionThreads` for the session's person; the platform's `WebSocketRoutes`. Bindings in [app.module.ts](../../app.module.ts).

## Traps

- The application never sees a frame, close code or `ws`: frames are the contracts' codec behind the `RelayLink` port; the domain can't import contracts, so `HELPER_NOTICE_CODES` and `SLOW_ROUND_TRIP_MS` mirror them (`devices-relay.test.ts` checks); the `adb-key` frames are built in an adapter behind `AdbKeyInput`.
- `RunEnvironmentStarted` handlers run inside the Task's step: only attach (no step) and wait for READY at most 10 s, never throwing; reconnecting runs there and never starts a run environment.
- A stop forgets the environment before its containers stop; weigh that as the helper ends, not later in the device's lock.
- Relays and run holds live in memory: the sweep (from `office.ts`, never module start) ends open records as tab closed and holds as run ended; holds also end at shutdown and start (the release before reads every open record as a Task's).
- A round trip that didn't matter is dropped, not saved (a 5 s PING never writes).
- adb steps and pairing run detached under their own `adb:<id>` key, never holding the device's lock; each result is weighed against the record as it is then.
- The adb private key and a pairing code never leave the service: only into the helper's or `adb pair`'s stdin, never a record, log, event, response, command line or variable (`project-devices.test.ts` scans them all).
- A wireless phone keeps its endpoint while Waiting; a Waiting wireless record with a null endpoint ends as device unplugged at the next start.
- A Project device is given back only in `ProjectDevices`' `ConnectedDeviceChanged` handler, under the record's lock: it never takes a `ConnectedDevices` lock, calls back in, or throws.
- `ever_connected` is kept on the record, never in memory.
- Lend and hold run the holder check and insert in one transaction holding the Project device's row (`withDeviceLocked`), the insert in a savepoint.
- Task-only paths never see a hold; a run waiting for a USB Android phone, and an Agent's start of an emulator (`readAfterAdb`), are answered only after `followAndroidUsb`'s adb steps.
- Agent-facing words never name a Project device's Address or Port.
- `ScriptedAdb` is built, not a fixture: `src/e2e.ts` hooks it into the scripted runtime's `onAttach`; `devicesTestbed` uses it too.
- An emulator's record is an ordinary `ConnectedDevice` behind `ConnectedDeviceRepository`, but its row is in `android_emulators`: the release before can't read its kind and states in `connected_devices`.
- `TaskEmulators` ends an emulator's processes only from `ConnectedDeviceChanged`, so whatever ends the record wipes it; never stop one beside its record.
- `AwaitedEmulators` answers at once while an emulator waits for the run environment: only the Agent's own command starts that, which can't run while its call waits.
- A recording is kept in memory by its emulator until it is saved, also after Android's limit ended it; `RecordingsGoingOn` alone says it still records, which `EmulatorLine` reads.
- Turns are given under one lock, taken detached and never awaited by a `ConnectedDeviceChanged` handler, and none before `sweep()` or as the service stops; an emulator holds its place until its processes are gone, not only until its record ends.
- Only bytes past adb's CNXN and AUTH count as use (`adb-connection-use.ts`): the helper's own reconnects would else keep one alive for ever.
- The emulator is never started with `-grpc` outside its guard, whose rules let only the forwarder reach it, nor the guard's start changed without `npm run emulator-check`: only a real one proves it.
- The scripted emulator (`ScriptedAndroidEmulators`) is built, not a fixture: `src/e2e.ts` runs it, each booting at once.
- One device pairs in one environment at a time (`office-<office>-pairing-<id>`); a cut-off pairing finds itself out of `running` and writes nothing more.

## Spec

- [2.13 Connected devices](../../../../../docs/spec/2.13-connected-devices.md), [2.13.1 Android emulator](../../../../../docs/spec/2.13.1-android-emulator.md), [5.5 Git and isolation](../../../../../docs/spec/5.5-git-and-isolation.md), [screens/task-page.md](../../../../../docs/spec/screens/task-page.md), [screens/project-page.md](../../../../../docs/spec/screens/project-page.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

ConnectedDevices, CONNECTED_DEVICES_VARIABLE, DeviceToConnect, DeviceHold, DeviceHoldRequest, HeldDeviceOf, HoldingEnvironment, RunHolder, OpenDevices, ProjectDevices, TaskEmulators, ConnectedDeviceChanged, ProjectDeviceChanged, ProjectDeviceRefused, DevicesModule, DevicesModuleOptions, ScriptedAdb, ScriptedAndroidEmulators, AndroidEmulators

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: AndroidEmulators, ConnectedDevices, DevicesModule, OpenDevices, ProjectDevices, ScriptedAdb, ScriptedAndroidEmulators, TaskEmulators
- `apps/service/src/modules/actions`: ConnectedDeviceChanged, ConnectedDevices, ProjectDeviceRefused, ProjectDevices
- `apps/service/src/modules/activity`: ConnectedDeviceChanged
- `apps/service/src/modules/test-instances`: ConnectedDeviceChanged, ProjectDeviceRefused, ProjectDevices

## Domain events

- `domain/android-emulator-settings.ts`: AndroidEmulatorSettingsChanged
- `domain/connected-device-events.ts`: ConnectedDeviceChanged
- `domain/project-device-events.ts`: ProjectDeviceChanged

## HTTP routes (under `/api`)

- `GET /settings/android-emulators`: AndroidEmulatorSettingsController.read
- `GET /android-emulators/workstation`: AndroidEmulatorsController.workstation
- `GET /android-emulators/in-use`: AndroidEmulatorsController.inUse
- `GET /tasks/:taskId/devices`: DevicesController.list
- `POST /tasks/:taskId/devices`: DevicesController.connect
- `POST /tasks/:taskId/devices/wireless`: DevicesController.pair
- `POST /devices/:id/disconnect`: DevicesController.disconnect
- `GET /projects/:projectId/devices`: ProjectDevicesController.list
- `POST /projects/:projectId/devices`: ProjectDevicesController.add
- `PATCH /project-devices/:id`: ProjectDevicesController.change
- `DELETE /project-devices/:id`: ProjectDevicesController.remove
- `POST /project-devices/:id/pair`: ProjectDevicesController.pair

## Tables

- `adapters/postgres/android-emulators.schema.ts`: android_emulators, android_emulator_settings
- `adapters/postgres/connected-devices.schema.ts`: connected_devices
- `adapters/postgres/project-adb-keys.schema.ts`: project_adb_keys
- `adapters/postgres/project-devices.schema.ts`: project_devices

## Files

[FILES.md](FILES.md) lists every file with what it exports.
