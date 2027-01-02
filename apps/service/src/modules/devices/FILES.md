# Files of `apps/service/src/modules/devices`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `devices.fixtures.ts`: HELPER_VERSION, HELPER_ENDPOINT, PROJECT_ID, DeviceTasksForTests, RunEnvironmentSettingsForTests, DeviceFeatureForTests, CaptureFilesForTests, FireAlarmForTests, RunEnvironmentStartForTests, PairingDefinitionsForTests, FakeRelaySocket, LoopbackHelperOptions, loopbackHelper, framesWrittenTo, AndroidVersionsForTests, RunEnvironmentsOfTestbed, DevicesTestbed, devicesTestbed
- `devices.module.ts`: DevicesModuleOptions, DevicesModule
- Tests: devices-emulator-screen.test.ts, devices-emulator.test.ts, devices-project.test.ts, devices-relay.test.ts, devices-wireless.test.ts

## adapters/android-emulator/

- `adb-connection-use.ts`: AdbConnectionUse
- `emulator-adb-socket.ts`: EmulatorAdbSocket
- `emulator-screen-stream.ts`: followScreenStream, screenshotWithin
- `emulator-workstation.ts`: PROGRAM_PATH, EmulatorWorkstationPlaces, readEmulatorWorkstation, installedAndroidVersions
- `guarded-emulator-start.ts`: EMULATOR_NETWORK, ADB_SOCKET, SCREEN_SOCKET, GuardedEmulatorStart, guardRules, virtualDeviceFiles, GUARD_DIDNT_HOLD, BOOT_COMPLETED, EMULATOR_ARGUMENTS, guardedEmulatorCommand
- `screenshot-messages.ts`: screenshotRequest, framed, MessageReader, pngOfImage
- `workstation-android-emulators.ts`: WorkstationAndroidEmulatorsOptions, WorkstationAndroidEmulators
- `workstation-itself.ts`: workstationNetworks, defaultGateway, gatewayIn, workstationRoom, memoryIn, emulatorProcessors, processorsFor, processStartedAt
- Tests: adb-connection-use.test.ts, emulator-adb-socket.test.ts, emulator-screen-stream.test.ts, emulator-workstation.test.ts, guarded-emulator-start.test.ts, workstation-android-emulators.test.ts, workstation-itself.test.ts

## adapters/device-helper/

- `adb-key-frames.ts`: AdbKeyFrames

## adapters/http/

- `android-emulator-office-actions.controller.ts`: AndroidEmulatorOfficeActionsController
- `android-emulator-settings-office-actions.controller.ts`: AndroidEmulatorSettingsOfficeActionsController
- `android-emulator-settings.controller.ts`: AndroidEmulatorSettingsController
- `android-emulators.controller.ts`: AndroidEmulatorsController
- `device-office-actions.controller.ts`: DeviceOfficeActionsController
- `device-refusals.filter.ts`: DeviceRefusalsFilter
- `devices.controller.ts`: DevicesController, deviceResponse, turnResponse
- `project-devices.controller.ts`: ProjectDevicesController, projectDeviceResponse

## adapters/office-actions/

- `android-emulator-office-actions.ts`: AndroidEmulatorOfficeActions
- `android-emulator-settings-office-actions.ts`: AndroidEmulatorSettingsOfficeActions
- `android-emulator-words.ts`: emulatorStartWords, emulatorShutDownWords
- `device-office-actions.ts`: DeviceOfficeActions
- `person-in-session.ts`: personInSession
- Tests: android-emulator-office-actions.test.ts, android-emulator-settings-office-actions.test.ts, device-office-actions.test.ts

## adapters/office-tools/

- `android-emulator-screen-tools.ts`: AndroidEmulatorScreenTools
- Tests: android-emulator-screen-tools.test.ts

## adapters/postgres/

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

## adapters/projects/

- `projects-android-versions.ts`: ProjectsAndroidVersions
- `projects-device-feature.ts`: ProjectsDeviceFeature
- `projects-pairing-definitions.ts`: ProjectsPairingDefinitions
- `projects-run-environment-start.ts`: ProjectsRunEnvironmentStart
- `worktree-screen-capture-files.ts`: WorktreeScreenCaptureFiles
- Tests: worktree-screen-capture-files.test.ts

## adapters/run-environments/

- `run-environments-pairing-start.ts`: RunEnvironmentsPairingStart
- `run-environments-settings.ts`: RunEnvironmentsSettings

## adapters/scripted/

- `scripted-adb.ts`: ScriptedAdb
- `scripted-android-emulators.ts`: workstationWith, workstationWithoutSdk, SCRIPTED_SCREEN, ScriptedEmulator, ScriptedAndroidEmulators

## adapters/websocket/

- `android-emulator-settings-web-events.ts`: AndroidEmulatorSettingsWebEvents
- `connected-device-web-events.ts`: ConnectedDeviceWebEvents
- `device-relay-link.ts`: RelaySocket, SOCKET_HIGH_WATER_BYTES, RelayClock, DeviceRelayLink
- `device-relay-route.ts`: DeviceRelayRoute
- `emulator-screen-link.ts`: EmulatorScreenLink
- `emulator-screen-route.ts`: EmulatorScreenRoute
- `project-device-web-events.ts`: ProjectDeviceWebEvents

## adapters/work/

- `work-device-tasks.ts`: WorkDeviceTasks
- `work-fire-alarm.ts`: WorkFireAlarm

## application/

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

## domain/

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

## ports/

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
