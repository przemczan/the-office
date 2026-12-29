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

### ./

- `devices.fixtures.ts`: HELPER_VERSION, HELPER_ENDPOINT, PROJECT_ID, DeviceTasksForTests, RunEnvironmentSettingsForTests, DeviceFeatureForTests, CaptureFilesForTests, FireAlarmForTests, RunEnvironmentStartForTests, PairingDefinitionsForTests, FakeRelaySocket, LoopbackHelperOptions, loopbackHelper, framesWrittenTo, AndroidVersionsForTests, RunEnvironmentsOfTestbed, DevicesTestbed, devicesTestbed
- `devices.module.ts`: DevicesModuleOptions, DevicesModule
- Tests: devices-emulator-screen.test.ts, devices-emulator.test.ts, devices-project.test.ts, devices-relay.test.ts, devices-wireless.test.ts

### adapters/android-emulator/

- `adb-connection-use.ts`: AdbConnectionUse
- `emulator-adb-socket.ts`: EmulatorAdbSocket
- `emulator-screen-stream.ts`: followScreenStream, screenshotWithin
- `emulator-workstation.ts`: PROGRAM_PATH, EmulatorWorkstationPlaces, readEmulatorWorkstation, installedAndroidVersions
- `guarded-emulator-start.ts`: EMULATOR_NETWORK, ADB_SOCKET, SCREEN_SOCKET, GuardedEmulatorStart, guardRules, virtualDeviceFiles, GUARD_DIDNT_HOLD, BOOT_COMPLETED, EMULATOR_ARGUMENTS, guardedEmulatorCommand
- `screenshot-messages.ts`: screenshotRequest, framed, MessageReader, pngOfImage
- `workstation-android-emulators.ts`: WorkstationAndroidEmulatorsOptions, WorkstationAndroidEmulators
- `workstation-itself.ts`: workstationNetworks, defaultGateway, gatewayIn, workstationRoom, memoryIn, emulatorProcessors, processorsFor, processStartedAt
- Tests: adb-connection-use.test.ts, emulator-adb-socket.test.ts, emulator-screen-stream.test.ts, emulator-workstation.test.ts, guarded-emulator-start.test.ts, workstation-android-emulators.test.ts, workstation-itself.test.ts

### adapters/device-helper/

- `adb-key-frames.ts`: AdbKeyFrames

### adapters/http/

- `android-emulator-office-actions.controller.ts`: AndroidEmulatorOfficeActionsController
- `android-emulator-settings-office-actions.controller.ts`: AndroidEmulatorSettingsOfficeActionsController
- `android-emulator-settings.controller.ts`: AndroidEmulatorSettingsController
- `android-emulators.controller.ts`: AndroidEmulatorsController
- `device-office-actions.controller.ts`: DeviceOfficeActionsController
- `device-refusals.filter.ts`: DeviceRefusalsFilter
- `devices.controller.ts`: DevicesController, deviceResponse, turnResponse
- `project-devices.controller.ts`: ProjectDevicesController, projectDeviceResponse

### adapters/office-actions/

- `android-emulator-office-actions.ts`: AndroidEmulatorOfficeActions
- `android-emulator-settings-office-actions.ts`: AndroidEmulatorSettingsOfficeActions
- `android-emulator-words.ts`: emulatorStartWords, emulatorShutDownWords
- `device-office-actions.ts`: DeviceOfficeActions
- `person-in-session.ts`: personInSession
- Tests: android-emulator-office-actions.test.ts, android-emulator-settings-office-actions.test.ts, device-office-actions.test.ts

### adapters/office-tools/

- `android-emulator-screen-tools.ts`: AndroidEmulatorScreenTools
- Tests: android-emulator-screen-tools.test.ts

### adapters/postgres/

- `android-emulator-records.ts`: insertEmulator, findEmulator, updateEmulator, emulatorsOfTask, openEmulatorsOfProject, allOpenEmulators
- `android-emulators.schema.ts`: androidEmulators, androidEmulatorSettings
- `connected-devices.schema.ts`: connectedDevices
- `postgres-adb-key-repository.ts`: PostgresAdbKeyRepository
- `postgres-android-emulator-settings.ts`: PostgresAndroidEmulatorSettings
- `postgres-connected-device-repository.ts`: PostgresConnectedDeviceRepository, insertConnectedDevice, openOfProjectDevice, connectedDeviceRowOf, connectedDeviceOf
- `postgres-project-device-repository.ts`: PostgresProjectDeviceRepository
- `project-adb-keys.schema.ts`: projectAdbKeys
- `project-devices.schema.ts`: projectDevices
- `queries.ts`: Queries, isUniqueViolation
- Tests: postgres-adb-key-repository.test.ts, postgres-android-emulator-settings.test.ts, postgres-connected-device-repository.test.ts, postgres-project-device-repository.test.ts

### adapters/projects/

- `projects-android-versions.ts`: ProjectsAndroidVersions
- `projects-device-feature.ts`: ProjectsDeviceFeature
- `projects-pairing-definitions.ts`: ProjectsPairingDefinitions
- `projects-run-environment-start.ts`: ProjectsRunEnvironmentStart
- `worktree-screen-capture-files.ts`: WorktreeScreenCaptureFiles
- Tests: worktree-screen-capture-files.test.ts

### adapters/run-environments/

- `run-environments-pairing-start.ts`: RunEnvironmentsPairingStart
- `run-environments-settings.ts`: RunEnvironmentsSettings

### adapters/scripted/

- `scripted-adb.ts`: ScriptedAdb
- `scripted-android-emulators.ts`: workstationWith, workstationWithoutSdk, SCRIPTED_SCREEN, ScriptedEmulator, ScriptedAndroidEmulators

### adapters/websocket/

- `android-emulator-settings-web-events.ts`: AndroidEmulatorSettingsWebEvents
- `connected-device-web-events.ts`: ConnectedDeviceWebEvents
- `device-relay-link.ts`: RelaySocket, SOCKET_HIGH_WATER_BYTES, RelayClock, DeviceRelayLink
- `device-relay-route.ts`: DeviceRelayRoute
- `emulator-screen-link.ts`: EmulatorScreenLink
- `emulator-screen-route.ts`: EmulatorScreenRoute
- `project-device-web-events.ts`: ProjectDeviceWebEvents

### adapters/work/

- `work-device-tasks.ts`: WorkDeviceTasks
- `work-fire-alarm.ts`: WorkFireAlarm

### application/

- `adb-in-run-environment.ts`: ADB_MISSING, ADB_WITHOUT_PAIR, ADB_STEP_TIMEOUT_MS, StepEnd, AdbCheck, AdbPlace, AdbInRunEnvironment
- `android-emulator-limits.ts`: AndroidEmulatorLimits
- `android-usb-devices.ts`: ADB_RECONNECT_DELAY_MS, ADB_RECONNECT_INTERVAL_MS, ConnectedAndroidPhone, AndroidUsbDevices
- `awaited-emulators.ts`: AwaitedEmulators
- `connected-devices.ts`: CONNECTED_DEVICES_VARIABLE, ANDROID_SERIAL_VARIABLE, SERIAL_PATH_PREFIX, HELPER_START_TIMEOUT_MS, HELD_RELAY_WAIT_MS, DeviceToConnect, WirelessPhoneToPair, DeviceToLend, DeviceToHold, ConnectedDevices
- `device-helper-architecture.ts`: hostHelperArchitecture
- `device-holds.ts`: HoldingEnvironment, DeviceHoldRequest, DeviceHold, HeldDeviceOf, RunHolder
- `emulator-captures.ts`: SavedScreenshot, SavedRecording, EmulatorCaptures
- `emulator-line.ts`: LineNow, TurnWaitsForInWords, TurnOfEmulator, EmulatorNow, EmulatorLine
- `emulator-screens.ts`: ScreenWatcher, EmulatorScreens
- `open-devices.ts`: OpenDevice, OpenDevices
- `project-devices.ts`: UsbDeviceToAdd, WirelessDeviceToAdd, ProjectDeviceToAdd, ProjectDeviceEdit, SeenProjectDevice, PAIRING_ENVIRONMENT_START_TIMEOUT_MS, ProjectDevices
- `recordings-going-on.ts`: RecordingsGoingOn
- `task-emulators.ts`: EMULATORS_TICK, WorkstationFor, TaskEmulators
- `wireless-devices.ts`: PAIRING_TIMEOUT_MS, WIRELESS_RECONNECT_TIMEOUT_MS, PhoneToPair, PairedPhone, WirelessEnd, WirelessDevices
- Tests: adb-in-run-environment-runtime.test.ts, android-usb-devices.test.ts, connected-devices.test.ts, project-device-holds.test.ts, project-devices.test.ts, task-emulators.test.ts, wireless-devices.test.ts

### domain/

- `adb-key.ts`: AdbKey, ADB_KEY_BITS, newAdbKey, encodeAdbPublicKey, decodeAdbPublicKey
- `android-emulator-settings.ts`: AndroidEmulatorSettings, ANDROID_EMULATORS_AT_ONCE_BOUNDS, ANDROID_EMULATOR_IDLE_MINUTES_BOUNDS, DEFAULT_ANDROID_EMULATOR_SETTINGS, AndroidEmulatorSettingsRefused, AndroidEmulatorSettingsChanged, emulatorSettingsProblems
- `android-emulator.ts`: AndroidVersion, WorkstationCheck, EmulatorWorkstation, AndroidVersionChoice, NEWEST_INSTALLED, VersionToStart, versionToStart, START_WAIT_MS, RECORDING_LIMIT_SECONDS, BOOT_TIMEOUT_MS, ANDROID_DIDNT_START, THE_TASK_HAS_ONE, THE_TASK_HAS_NONE, FIRE_ALARM_IS_ON, TEST_INSTANCE_STARTS_NO_EMULATOR, TASK_NOT_STARTED, TASK_PARKED, SHUT_DOWN_BEFORE_IT_STARTED, emulatorTaskProblemsOf, NewAndroidEmulator, emulatorInLine, isEmulator, turnGiven, androidBooted, emulatorUsed, shutsDownAt
- `connected-device-events.ts`: ConnectedDeviceChanged
- `connected-device-refused.ts`: OtherTask, ConnectedDeviceRefused, ConnectedDeviceNotFound
- `connected-device.ts`: CONNECTED_DEVICE_KINDS, ConnectedDeviceKind, ProjectDeviceKind, ConnectedDeviceState, DisconnectedBecause, EmulatorTimes, HELPER_NOTICE_CODES, HelperNoticeCode, DeviceNotice, SLOW_ROUND_TRIP_MS, ROUND_TRIP_STEP_MS, DeviceUser, DeviceConnector, RunHolder, ConnectedDevice, ConnectedDeviceChange, RELAYED_KINDS, RUN_ENVIRONMENT_OFF, TASK_DONE, TASK_DROPPED, WIRELESS_IS_PAIRED, ALREADY_IN_THIS_TASK, alreadyConnectedTo, TaskOfDevice, ConnectRequest, taskProblemsOf, connectProblemsOf, NewConnectedDevice, connectingDevice, lentDevice, NewHeldDevice, heldDevice, isOpen, deviceConnected, stampStateSince, deviceBaudRateSet, deviceRoundTripMeasured, deviceNoticed, noticesOf, deviceWaiting, phonePaired, Disconnection, deviceDisconnected, connectedDevicesVariable, ANDROID_KINDS, adbSerialOf, androidSerialOf, didntAnswer, notPluggedIn, relayTabClosed, letGoBeforeConnecting, RUN_ENVIRONMENT_NOT_RUNNING, CONNECTED_DEVICES_SWITCHED_OFF, holdProblemOf, KIND_WORDS, STATE_WORDS, NOTICE_WORDS, detailsOf
- `emulator-turns.ts`: EMULATOR_NEEDS_GB, WorkstationRoom, TurnWaitsFor, TurnsNow, whatTheLineWaitsFor, gbOf, byTurn
- `project-device-events.ts`: ProjectDeviceChanged
- `project-device-refused.ts`: ProjectDeviceHolder, ProjectDeviceRefused, ProjectDeviceNotFound
- `project-device.ts`: PROJECT_DEVICE_NAME_MAX_LENGTH, ProjectDeviceRestState, ProjectDeviceState, ProjectDevicePairingStep, ProjectDeviceLastUse, ProjectDevice, ProjectDeviceChange, NEEDS_RUN_ENVIRONMENT_ON, NAME_LENGTH, PORT_RANGE, ONLY_WIRELESS_HAS_A_PORT, ONLY_WIRELESS_IS_PAIRED, PAIRING_CUT_OFF_BY_RESTART, PAIRING_CUT_OFF_BY_RUN_ENVIRONMENT_OFF, PAIRING_CUT_OFF_BY_SWITCH, PAIRING_ENVIRONMENT_DIDNT_START, NOT_ONE_OF_THE_PROJECTS, firstRestStateOf, projectDeviceNameOf, usbProjectDevice, PhonePlace, wirelessProjectDevice, projectDeviceRenamed, projectDevicePortChanged, pairingStarted, pairingStepped, pairingSucceeded, pairingFailed, pairingCutOff, projectDeviceStateOf, restStateAfter, lastUseOf, projectDeviceGivenBack, holderNameOf, inUseBy, beingPaired, alreadyAmongTheProjects, notOfTheTasksProject, ProjectDeviceHolder
- `wireless-address.ts`: WirelessAddress, wirelessAddressOf, wirelessDeviceKeyOf, adbSerialAt
- Tests: adb-key.test.ts, connected-device.test.ts, project-device.test.ts, wireless-address.test.ts

### ports/

- `adb-key-input.ts`: AdbKeyInput
- `adb-key-repository.fixtures.ts`: AdbKeysForTests
- `adb-key-repository.ts`: AdbKeyRepository
- `android-emulator-settings-store.fixtures.ts`: AndroidEmulatorSettingsForTests
- `android-emulator-settings-store.ts`: AndroidEmulatorSettingsStore
- `android-emulators.ts`: ScreenFollower, RunningEmulator, AndroidEmulators
- `connected-device-repository.fixtures.ts`: ConnectedDevicesForTests
- `connected-device-repository.ts`: ConnectedDeviceRepository
- `device-tasks.ts`: DeviceTask, DeviceTasks
- `office-fire-alarm.ts`: OfficeFireAlarm
- `pairing-definitions.ts`: PairingDefinition, PairingDefinitions
- `pairing-environment-start.ts`: RunningPairingEnvironment, PairingEnvironmentToStart, PairingEnvironmentStart
- `project-android-versions.ts`: ProjectAndroidVersions
- `project-device-repository.fixtures.ts`: ProjectDevicesForTests
- `project-device-repository.ts`: ProjectDeviceUpdate, LockedProjectDevice, ProjectDeviceRepository
- `project-features.ts`: ProjectDeviceFeature
- `project-run-environment-settings.ts`: ProjectRunEnvironmentSettings
- `relay-link.ts`: HelperProcess, HelperOpening, HelperListener, RelayClose, RelayLink
- `run-environment-start.ts`: RunEnvironmentStart
- `screen-capture-files.ts`: CaptureOfTask, ScreenCaptureFiles
- `session-people.ts`: SessionPeople
