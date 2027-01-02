# Files of `apps/service/src/modules/test-instances`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.fixtures.ts`: ANN, APK_PATTERN, BRANCH_FILES, BUILD_SECRET, BUILD_TARGET, PROJECT_SECRET, TARGET_SECRET, TESTBED_OFFICE_PORT, testInstancesTestbed, WEB_TARGET, TestInstancesTestbed
- `test-instances.fixtures.ts`: TESTBED_OFFICE_PORT, ANN, TARGET_SECRET, PROJECT_SECRET, BRANCH_FILES, WEB_TARGET, BUILD_SECRET, APK_PATTERN, BUILD_TARGET, PIXEL, INSTALL_TARGET, TestInstancesTestbed, testInstancesTestbed, officeActionProviders
- `test-instances.module.ts`: TestInstancesModuleOptions, TestInstancesModule
- Tests: test-build-files-http.test.ts, test-instance-builds.test.ts, test-instance-installs.test.ts, test-instance-proxy.test.ts, test-instances-http.test.ts, test-instances.test.ts

## adapters/devices/

- `devices-install-devices.ts`: DevicesInstallDevices

## adapters/http/

- `test-build-files.controller.ts`: TEST_BUILD_LINK_PATH, TestBuildFilesController
- `test-instance-office-actions.controller.ts`: TestInstanceOfficeActionsController
- `test-instance-open.controller.ts`: TestInstanceOpenController
- `test-instance-refusals.filter.ts`: TestInstanceRefusalsFilter
- `test-instance-responses.ts`: instanceResponse
- `test-instance-settings.controller.ts`: TestInstanceSettingsController
- `test-instances.controller.ts`: TestInstancesController
- Tests: test-instance-open.controller.test.ts

## adapters/network/

- `node-workstation-addresses.ts`: NodeWorkstationAddresses

## adapters/office-actions/

- `test-instance-office-actions.ts`: RequestPage, TestInstanceOfficeActions
- Tests: test-instance-office-actions.test.ts

## adapters/postgres/

- `postgres-test-instance-repository.ts`: PostgresTestInstanceRepository
- `postgres-test-instance-settings.ts`: PostgresTestInstanceSettings
- `test-instances.schema.ts`: testInstances, testInstanceSettings
- Tests: postgres-test-instance-repository.test.ts

## adapters/projects/

- `projects-test-targets.ts`: ProjectsTestTargets

## adapters/proxy/

- `node-http-proxy-listeners.ts`: HAND_OFF_PATH, NodeHttpProxyListeners
- `proxy-cookies.ts`: instanceCookieName, appCookiePrefix, instanceCookie, cookieValue, appCookieHeader, browserSetCookie
- `proxy-hosts.ts`: addressedToProxy, reachableHostnames, hostnameOf
- `proxy-pages.ts`: ProxyPage, OfficeLink, signedInPage, openFromTheOfficePage, usedLinkPage, notRunningPage, appDidNotAnswerPage
- Tests: proxy-hosts.test.ts

## adapters/websocket/

- `test-instance-web-events.ts`: TestInstanceWebEvents

## adapters/work/

- `work-initiatives.ts`: WorkInitiatives

## application/

- `adb-install.ts`: AdbPlace, runAdbInstall
- `build-outputs.ts`: KeptFile, KeptOutputs, keepOutputs
- `instance-files.ts`: LineMask, InstanceFiles
- `running-test-instances.ts`: RunningTestInstance, RunningTestInstances
- `test-build-links.ts`: LinkedFile, TestBuildLinks
- `test-build-retention.ts`: REMOVING_ENDED_BUILDS, TestBuildRetention
- `test-instance-hand-offs.ts`: HAND_OFF_MS, TestInstanceHandOffs
- `test-instance-limits.ts`: OfficePort, TestInstanceLimits
- `test-instance-proxy.ts`: OfficeHost, TestInstanceProxy
- `test-instances.ts`: LaunchableTarget, LaunchableInstall, TestInstanceOnBranch, InitiativeTarget, InitiativeTestProject, ProjectTestBranch, ProjectTestInstances, Launch, InstanceLog, TestInstances

## domain/

- `device-install.ts`: INSTALL_TIMEOUT_MINUTES, INSTALL_TIMEOUT_MS, INSTALL_RAN_OUT, NO_APK, buildTargetGone, overUsb, buildFailed, deviceLetGo, deviceDidNotAnswer, holderNameOf, reusingWords, buildingWords, apksOf, ignoredWords, adbInstallArguments, AdbInstallEnd, installFailureOf
- `entry-point.ts`: TargetEntryPoint, DEVCONTAINER_SERVICE_BUILDS_NOTHING, WorkstationBuildCommand, workstationBuildCommandOf
- `stop-reason.ts`: StopReason, BY_USER, BY_RESTART, BY_TEST_TARGETS_OFF, stopWords, RESTARTED_WHILE_BUILDING, RESTARTED_WHILE_INSTALLING, INITIATIVE_NOT_ACTIVE, RUN_ENVIRONMENT_OFF, RUN_ENVIRONMENT_OFF_FOR_INSTALL, noInitiativeBranch, notLaunchable, notRunning, missingCommands, secretsWithoutValue
- `test-build.ts`: BUILD_TIMEOUT_MINUTES, BUILD_TIMEOUT_MS, TEST_INSTANCE_MARK, KEPT_BUILDS, KEPT_AFTER_INITIATIVE_ENDS_DAYS, KEPT_AFTER_BUILT_DAYS, TEST_BUILD_LINK_MS, BuildEnd, buildFailureOf, commandBeforeFailureOf, outputPatternProblem, noMatch, outsideTheCheckout, keptNamesOf, mediaTypeOf, hasFile, buildsPastTheKept, initiativeEndedLongAgo, builtLongAgo, FILES_REMOVED_FOR_NEWER, filesRemovedAsInitiativeEnded, FILES_REMOVED_AFTER_BUILT
- `test-instance-events.ts`: TestInstanceLaunched, TestInstanceStateChanged, TestInstanceCommitRecorded, TestInstanceFilesRemoved, TestInstanceRemoved, TestInstanceSettingsChanged
- `test-instance-refused.ts`: TestInstanceRefused, NOT_REMOVABLE, TestInstanceNotFound
- `test-instance-settings.ts`: TestInstanceSettings, DEFAULT_SETTINGS, settingsProblems, freeProxyPort, everyPortInUse, ActiveInstanceName, overTheLimit
- `test-instance.ts`: TestInstanceKind, TestInstanceState, ACTIVE_STATES, TestInstanceDeviceKind, TestInstanceDevice, BuiltFor, LaunchingUser, LaunchedBy, launchingUserOf, TestInstance, TestInstanceRunAs, TestInstanceChange, isActive, countedTowardTheLimit, launchedInstance, withCommit, withBuild, startedInstalling, installed, startedRunning, built, filesRemoved, isRemovable, removed, stopped, failed
- Tests: device-install.test.ts, entry-point.test.ts, test-build.test.ts, test-instance.test.ts

## ports/

- `initiatives.fixtures.ts`: InitiativesForTests
- `initiatives.ts`: InitiativeForTestInstances, Initiatives
- `install-devices.fixtures.ts`: InstallDevicesForTests
- `install-devices.ts`: ProjectDeviceOf, InstallHoldRequest, InstallHold, InstallDevices
- `project-test-targets.fixtures.ts`: TargetForTests, InstallTargetForTests, RunTargetForTests, ProjectForTests, ProjectTestTargetsForTests
- `project-test-targets.ts`: ListedTarget, ListedInstall, InstanceMask, TargetVariable, CommandBefore, WorkstationBuild, WorkstationBuildEnd, TargetLaunch, InstallLaunch, InstallSettings, ProjectTestTargets
- `proxy-listeners.ts`: ProxyListeners
- `session-people.ts`: SessionPeople
- `test-instance-repository.fixtures.ts`: TestInstanceRepositoryForTests
- `test-instance-repository.ts`: BuildsOf, TestInstanceRepository
- `test-instance-settings-store.fixtures.ts`: TestInstanceSettingsForTests
- `test-instance-settings-store.ts`: TestInstanceSettingsStore
- `workstation-addresses.ts`: InterfaceAddress, WorkstationAddresses
