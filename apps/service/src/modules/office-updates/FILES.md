# Files of `apps/service/src/modules/office-updates`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.fixtures.ts`: createOfficeCheckout, OfficeCheckoutForTests, updateSystem
- `office-updates.module.ts`: OfficeUpdatesOptions, OfficeUpdatesModule

## adapters/docker/

- `container-restart.ts`: ContainerRestart
- `docker-cli-office-container.ts`: DOCKER_SOCKET, UPDATER_LABEL, UPDATER_ENTRY, containerIdFrom, officeContainerFrom, composeProjectFrom, hostPathOf, updaterRunArguments, DockerCliOfficeContainer
- `updater-hand-off.ts`: UpdaterHandOff
- Tests: docker-cli-office-container.test.ts

## adapters/filesystem/

- `filesystem-office-release-stamp.ts`: FilesystemOfficeReleaseStamp
- `filesystem-update-folder.ts`: FilesystemUpdateFolder
- `launcher-hand-off.ts`: LauncherHandOff
- `launcher-restart.ts`: LauncherRestart

## adapters/git/

- `command-line-office-checkout.ts`: CommandLineOfficeCheckout
- `office-checkout.fixtures.ts`: OfficeCheckoutForTests, createOfficeCheckout
- Tests: command-line-office-checkout.full.test.ts, command-line-office-checkout.test.ts

## adapters/github/

- `github-office-releases.ts`: GitHubOfficeReleases
- Tests: github-office-releases.test.ts

## adapters/http/

- `office-update-office-actions.controller.ts`: OfficeUpdateOfficeActionsController
- `office-update-response.ts`: officeUpdateResponse
- `office-updates.controller.fixtures.ts`: refusalOf, AnnouncedResults
- `office-updates.controller.ts`: OfficeUpdatesController
- `scheduled-exit-refusals.filter.ts`: ScheduledExitRefusalsFilter
- Tests: office-restart.controller.test.ts, office-updates.controller.full.test.ts, office-updates.controller.test.ts, released-office-updates.controller.test.ts

## adapters/office-actions/

- `office-update-office-actions.ts`: OfficeUpdateOfficeActions
- Tests: office-update-office-actions.test.ts

## adapters/websocket/

- `office-update-web-events.ts`: OfficeUpdateWebEvents

## application/

- `installed-office.ts`: InstalledOffice
- `office-install.ts`: OfficeInstallSetting
- `office-restarts.ts`: NO_RESTART_SCHEDULED, RESTARTING, OfficeRestarts
- `office-updates.ts`: OFFICE_UPDATE_CHECK, UP_TO_DATE, ALREADY_SCHEDULED, NOTHING_SCHEDULED, UNDER_WAY, RESTART_SCHEDULED, OfficeUpdateCheck, OfficeUpdateTargetFound, OfficeUpdateFound, OfficeUpdateView, OfficeUpdates
- `scheduled-exits.ts`: GoAhead, ScheduledExits
- Tests: scheduled-exits.test.ts

## domain/

- `install-kind.ts`: InstallKind, installKindOf
- `office-commit.ts`: OfficeCommit, shortCommit
- `office-container.ts`: ComposeProject, ContainerMount, RunningOfficeContainer, OfficeContainerRead, imageRepository, composeFilesOutside
- `office-release.ts`: OfficeRelease, releaseWords
- `office-update-events.ts`: OfficeUpdateChecked, OfficeUpdateScheduled, OfficeRestartScheduled, ScheduledExitCancelled, OfficeUpdated, OfficeUpdateFailed
- `office-update-request.ts`: OfficeUpdateRequest, RestartRequest, LauncherRequest
- `office-update-result.ts`: OfficeUpdateStep, OfficeUpdateResult, stepWords
- `office-update-target.ts`: OfficeUpdateTarget, targetWords
- `office-version.ts`: OfficeVersion, parseVersion, compareVersions, isNewer, versionText, officeVersionWords
- `published-release.ts`: ReleaseAsset, PublishedRelease, TarballAssets, tarballName, tarballAssetsOf
- `restart-refusal.ts`: RestartState, NO_LAUNCHER_TO_RESTART, NOT_INSTALLED_TO_RESTART, UPDATE_SCHEDULED_ALREADY, RESTART_SCHEDULED_ALREADY, dockerUnreachable, noRestartPolicy, containerRestartRefusal, alreadyScheduled, restartRefusal
- `scheduled-exit-refused.ts`: ScheduledExitRefused
- `scheduled-exit.ts`: OfficeScheduledExit
- `update-refusal.ts`: CheckoutState, ReleaseState, ContainerState, UpdateState, NO_LAUNCHER, LOCAL_CHANGES, NO_UPSTREAM, NOT_INSTALLED, NO_REPOSITORY, NO_DOCKER_SOCKET, diverged, noTarball, notComposed, composeFilesElsewhere, updateRefusal
- Tests: office-version.test.ts, restart-refusal.test.ts, update-refusal.full.test.ts, update-refusal.test.ts

## ports/

- `office-checkout.ts`: UpstreamRead, OfficeCheckout
- `office-container.ts`: UpdaterRequest, StartedUpdater, OfficeContainer
- `office-release-stamp.ts`: OfficeReleaseStamp
- `office-releases.ts`: OfficeReleases
- `restart-hand-off.ts`: RestartHandOff
- `update-folder.ts`: UpdateFolder
- `update-hand-off.ts`: HandedOff, UpdateHandOff
- `update-system.fixtures.ts`: TEST_ARCHITECTURE, updateSystem
- `update-system.ts`: UpdateSystem
