# Projects surface: map

## Owns

- The Projects page (`projects-page.tsx`: list beside the open Project in the shell's `SectionLayout`, a select in the Project's head at 1224px and under, `NoProjectOpen`), Add a Project (`add-project-dialog.tsx`, `add-project-source.ts`, `repository-clone-step.tsx`, `github-repository-picker.tsx`, `project-details-step.tsx`), and asking Devops to onboard (`AskDevopsButton`).
- A Project's page and sections: Overview (`overview/`, tiles), Files and the Repository file browser (`repository-files/`, `file-preview.tsx`), onboarding (`onboarding-block.tsx`, `OffBoardTaskStatus`), Commands, Environment (with the Environment check, the Workstation commands block, `workstation-commands-block.tsx`, and the Git operations block, `git-operations-block.tsx`), Run environment.
- More sections: Engine (`engine-stand-ins.tsx`, `engine-people.tsx`), Pipelines (`pipelines/`, with the Pipeline for publishing a branch), Features (`features-block.tsx`), Devices (`devices-block.tsx`, `android-emulator-block.tsx`), Test targets and Test instances, Actions (`actions/`, `run-window.tsx`), GitHub issues, Appearance, Skills, Server values, Project space (`project-space-block.tsx`).
- Routines (`routines/`): the list, an open one and its editor (`routine-editor-dialog.tsx`, whose draft is `routine-draft.ts`), its runs and Run now (`routine-runs.tsx`); its Overview tile.
- Installed apps (`installed-apps/`): the list with its removed apps, Add, and an open app (`installed-app-page.tsx`: head, one note, tabs as routes, `?run=<id>` over any of them); its Overview tile. Back up, Restart and Update ask in `change-dialogs.tsx`, then open their run (`run-window.tsx`).
- Installed apps, what Agents may do: `permissions-tab.tsx`; the Shelf tools that may read one: `tools-reading-card.tsx`. Full access: its windows (`full-access-dialogs.tsx`) and its cards on Server setup (`full-access-cards.tsx`).
- CI: the two CI failure settings (`ci-failures-block.tsx`).
- Run environment words (`run-environment-words.ts`) and, in its section, the Shared cache (`shared-cache-block.tsx`); under Test instances, the build cache volume (`build-cache-block.tsx`).

## Talks to

- The service through `src/api/` (see [the web app's map](../../MAP.md)); the shell's Pipelines kit, test-instance and device parts, `ImportIssuesDialog`, `StandInEngineRows`, engine words.

## Traps

- Project space: `ProjectSpaceSet` reaches the web only as `files-space.changed`, so the block refreshes the Projects and Files spaces itself after a set, an Unset or Try again.
- `/projects` is the parent route of every Project's (the list stays beside the open one); Overview has no redirect (it would drop `?chat=…&thread=…`); `.project-page` is the `page` container; `ProjectPage` shows `Missing` for an unknown Project.
- Add a Project lays out by its own `add-project` container (the window sits on the body).
- `off-board-task.fixtures.tsx` waits for reads in a second `act`, as reads start once the first render commits.
- The Run environment tab hides while Off; turning it On is Features' row.
- The design system's `SegmentedControl` can't disable a segment: Test targets' unbuilt kinds are dimmed and ignored by `onChange`.
- A test target's Secret value is kept under its name: renaming loses it until typed. The variables editor is keyed on the saved environment; another tab's save resets it.
- The GitHub issues block reads `GET /projects/:id/issues` with `retry: false` under `OPEN_ISSUES`, never the Projects' key.
- A `Switch` with a `label` doesn't name it and flips on any click in the label: rows use bare `Switch`es in a `role="group"` named by the row; `design-system/` stays as exported.
- Commands may be blank ("Not set"); a set one can't be cleared and a key never changes (the pencil never offers it). The before and after publishing lines are the exception: blank clears.
- The force needs a Project default: going back to "Office's default" sends `default` and `force` null together after asking; a new engine type sends the force fitted (`forceOnType`).
- `NameCard` (in Appearance) and `AppearanceBlock` hold a draft only while it differs from the saved mark; How it looks draws `.appearance-sample-item`, never `.project-head` (tests find the real ones). Pass `ProjectMark` the whole record (it shows the Icon only with `id` and `icon`).
- No event follows Server values: a save puts the answer in the query, under the Project's key.
- `skill.used` refetches that Project's skills by exact key only.
- The Action editor keeps one draft across kinds and sends only the chosen kind's; Leaves the workstation is kept as sent.
- Devices: a pairing's end is learned only from `project-device.changed`, never the Pair answer.
- Android emulator: the card reads the workstation without its Project and words a gone version itself; the read for a Project says that first and hides what else is missing.
- The Pull requests tile's Publish a branch… button opens the shell's window with the Project fixed, held by the Overview like the Run window, as crossing a breakpoint re-parents the tiles; the Branch picker lives in the shell (`shell/branch-picker/`).
- `useLaneCount` is undefined on the first render: tiles placed by a guess would move lanes, mounting anew and sending every read twice.
- Recent activity reads `projectQueries.settingChanges` under the Projects' key, and merges in `projectQueries.gitStateOperations` by when each started (the Git operations block's read).
- Installed apps: opening the list, an app or its Logs posts `readings/…` with `onlyIfOld` once per app (`useReadIfOld`), its refusal silent; the tile must read nothing on a Server.
- `readings/…` answers a run that may not have started; the newest shown is the newest that ran, so why a reading failed comes from the answer (`useNewestReading`), and Status's from `statusFailure` too.
- The Permissions tab's draft goes as soon as it equals what is saved, so a save clears it by the app read again, never by itself.
- An open Installed app's tabs share names with the Project's (Overview, Commands): a test scopes to `.installed-app-tabs`.
- On a phone the top bar's Back (the Project page's `parent`) replaces `‹ All Projects`; the Engine and Actions history tables are `narrow="own-box"`.

## Spec

- [2.1.1 Projects](../../../../../docs/spec/2.1.1-projects.md), [screens/projects.md](../../../../../docs/spec/screens/projects.md), [screens/project-page.md](../../../../../docs/spec/screens/project-page.md), [2.15 Actions](../../../../../docs/spec/2.15-actions.md), [2.20 Routines](../../../../../docs/spec/2.20-routines.md), [2.18 Installed apps](../../../../../docs/spec/2.18-installed-apps.md)
- [2.12 Test instances](../../../../../docs/spec/2.12-test-instances.md), [2.13 Connected devices](../../../../../docs/spec/2.13-connected-devices.md), [5.4.5 Engines and cascade](../../../../../docs/spec/5.4.5-engines-and-cascade.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Files

### ./

- `add-project-dialog.tsx`: AddProjectDialog
- `add-project-source.ts`: WhereItIs, WHERE_IT_IS_OPTIONS, ProjectSource, whereItIsOf, sourceKeyOf, sourceNameOf, NEW_BASE_BRANCH, draftFromSource
- `android-emulator-block.tsx`: AndroidEmulatorBlock
- `android-emulator-words.ts`: NEWEST_INSTALLED, VERSION_HINT, EMULATOR_NEEDS_RUN_ENVIRONMENT, emulatorNoteWords, versionChosenWords, notInstalledLabel, versionGoneWords, workstationLacks
- `appearance-block.tsx`: AppearanceBlock
- `appearance-preview.tsx`: AppearancePreview
- `build-cache-block.tsx`: BuildCacheBlock
- `change-port-window.tsx`: ChangePortWindow
- `ci-failures-block.tsx`: CiFailuresBlock
- `commands-before-field.tsx`: CommandsBeforeField, Marked
- `commands-block.tsx`: CommandsBlock
- `device-pairing-window.tsx`: DevicePairingWindow
- `devices-block.tsx`: DevicesBlock
- `devices-words.ts`: ADD_A_DEVICE, PHONE_OVER_WIRELESS, ADD_WIRELESS_TITLE, DEVICE_NOT_SAVED, PHONE_NOT_PAIRED, NEEDS_RUN_ENVIRONMENT, NEEDS_RUN_ENVIRONMENT_WHY, NO_PROJECT_DEVICES, USB_NOTE, DIDNT_ANSWER_LINE, PORT_HINT, devicesNoteWords, pairingEnvironmentWords, pairAgainTitle, PAIRING_STEP_WORDS, PAIRING_STEPS, changePortTitle, noPairingNeededWords, removeHeldWords, pairedToastWords, addedToastWords, renamedToastWords, portSavedToastWords, removedToastWords, addressWords, PairingProgress, pairingProgressOf
- `engine-block.fixtures.tsx`: PROJECT, projectWith, ROLES, engineCard, closeCard, savedAs, PUT_ENGINE, STAND_INS, USE_OWN_STAND_INS, refused, selectIn, pick, optionLabels, groupOf, shownDialog, click
- `engine-block.tsx`: EngineBlock
- `engine-people.tsx`: EngineGroup, Forced, EnginePeople
- `engine-stand-ins.tsx`: EngineStandIns
- `environment-check-block.tsx`: EnvironmentCheckBlock
- `environment-labels.ts`: ALLOWED_BY_AUTHORITY, checkBadge, worktreeCheckLabel, worktreeCheckDetail, commandCheckLabel, runSummary, formatDuration, SecretVariableDraft, EnvironmentDraft, draftOf, draftChanged, withNewSecret, secretValueKept, environmentOf
- `environment-variables-block.tsx`: EnvironmentVariablesBlock, SecretVariables
- `feature-words.ts`: FEATURE_ROWS, FEATURE_NEEDS, featureName, needsWords, switchedOffWords
- `features-block.tsx`: FeaturesBlock
- `file-preview.tsx`: FilePreview, RepositoryFileLinks, filesAddress, FileContents
- `files-search.ts`: ProjectFilesSearch, projectFilesSearchOf
- `files-section.tsx`: ProjectFilesSection
- `git-operation-words.ts`: NO_GIT_OPERATIONS, GIT_OPERATION_NAMES, GIT_OPERATION_OUTCOMES, INTERRUPTED_WORDS, shortCommit, madeByWords, allowedByWords, snapshotWords, beforeAfterWords, pathsOf, GIT_ACTIVITY_LEAD, gitActivityWords
- `git-operations-block.tsx`: GitOperationsBlock
- `github-repository-picker.tsx`: useGitHubRepositoriesEarly, GitHubRepositoryPicker
- `github-repository-words.ts`: RepositoryRow, repositoryRowsOf, repositoryKeyOf, repositoryAddressOf, matchIn, pushedWords
- `mark-picker.tsx`: MarkPicker
- `name-card.tsx`: NameCard
- `off-board-task-status.tsx`: OffBoardTaskStatus, StartRefusal
- `off-board-task-words.ts`: queuePlaceWords, offBoardStartWords
- `off-board-task.fixtures.tsx`: TASK_ID, DECISION_ID, THREAD_ID, offBoardTask, PROJECT, serving, rendered, pressed, buttonWith, linkWith
- `onboarding-block.tsx`: useOnboarding, OnboardingBadge, OnboardingBlock
- `project-block.tsx`: ProjectBlock
- `project-details-step.tsx`: ProjectDetailsStep
- `project-engine-words.ts`: WHERE_SESSIONS_RUN, WHERE_SESSIONS_RUN_NOTE, FOR_EVERYONE, FOR_EVERYONE_NOTE, FORCE_LABEL, PICK_A_TYPE_FIRST, PER_PERSON, PER_PERSON_NOTE, PERSONS_SETTING, FORCED_ABOVE, EVERYONE_HAS_A_ROW, NOBODY_HAS_A_SETTING, TURN_OFF_THE_FORCE_TOO, STAND_IN_ENGINES, STAND_IN_ENGINES_NOTE, USE_OWN_LIST, FROM_SETTINGS_ENGINES, OFFICE_HAS_NO_STAND_IN, ANOTHER_ENGINE_TYPE_NOTE, noStandInWords, standInsToast, forceNote, turnOffTheForceWords, modelEffortWords, typeToast, forceToast, addWindowTitle, editWindowTitle, removeWindowTitle, REMOVE_WINDOW_TEXT, nothingIsSetHint, addedToast, savedToast, removedToast, roleCardHint, forcedAboveHint, typeChoicesOf, personTypesOf, forceOnType, setsAnything, mergedSettings, peopleWith
- `project-image-versions.tsx`: ProjectImageVersions
- `project-item-line.tsx`: ProjectItemLine, whereItLives
- `project-labels.ts`: installInputsFrom, MARK_COLOUR_LABELS
- `project-logo.tsx`: ProjectLogo
- `project-page.tsx`: useOpenProject, ProjectPage
- `project-sections.tsx`: ProjectCommandsSection, ProjectEnvironmentSection, ProjectIssuesSection, ProjectCiSection, ProjectRunEnvironmentSection, ProjectDevicesSection, ProjectTestTargetsSection, ProjectEngineSection, ProjectSkillsSection, ProjectServerValuesSection, ProjectProjectSpaceSection, ProjectFeaturesSection, ProjectAppearanceSection
- `project-space-block.tsx`: ProjectSpaceBlock
- `projects-page.tsx`: ProjectsPage, NoProjectOpen
- `remote-needs-words.ts`: RemoteNeedsLine, remoteNeedsLine
- `repository-clone-step.tsx`: ClonedRepository, RepositoryCloning, useRepositoryCloning, RepositoryCloneStep, CloneRefusal, CloneProgress, repositoryNameOf
- `run-environment-block.tsx`: RunEnvironmentBlock
- `run-environment-words.ts`: RUN_ENVIRONMENT_QUESTION, RUN_ENVIRONMENT_QUESTION_HINT, RUN_ENVIRONMENT_ANSWER_LABELS, RUN_ENVIRONMENT_ANSWERS, settingChosenWords, setUpWords
- `server-values-block.tsx`: ServerValuesBlock
- `server-values-draft.ts`: ServerValuesDraft, serverValuesDraftOf, serverValuesChangeOf, officeWideWords, projectValueWords, leavesServerOut
- `set-up-task-line.tsx`: SetUpTaskLine
- `shared-cache-block.tsx`: SharedCacheBlock
- `shared-cache-words.ts`: SHARED_CACHE_LABEL, NO_FILL_COMMAND, contentsWords, fillWords, filesFrom
- `skills-block.tsx`: SkillsBlock
- `stand-in-changes.ts`: StandInChange, saveStandInChange, standInsAfter
- `test-instances-block.tsx`: TestInstancesBlock
- `test-instances-words.ts`: TEST_INSTANCES_NOTE, nothingToLaunchWords, LAUNCH_FOOT, OTHER_BRANCHES, REMOVE_STOPPED_INSTANCES, removeStoppedConfirmWords, removedInstancesToast
- `test-target-words.ts`: setterName, setByWords, targetSetByWords, secretsNeedingValues, needsRunEnvironment, TestTargetDraft, NEW_TEST_TARGET_DRAFT, testTargetDraftOf, RunnableCommand, runnableCommandsOf, unknownCommandKeys, notACommandWords, targetDetailsWords, notABuildTargetWords, movedBy, withNewTargetSecret, editedTestTargetOf, keptTestTarget, testTargetsWith
- `test-targets-block.tsx`: TEST_TARGETS_ANCHOR, TestTargetsBlock, testTargetsDraftOf
- `version-tile.tsx`: VersionTile
- `work-block.tsx`: WorkBlock
- `workstation-commands-block.tsx`: NO_WORKSTATION_COMMANDS, WorkstationCommandsBlock
- Tests: add-project-dialog.test.tsx, android-emulator-block.test.tsx, build-cache-block.test.tsx, ci-failures-block.test.tsx, commands-block.test.tsx, devices-block.test.tsx, engine-block.test.tsx, engine-people.test.tsx, environment-labels.full.test.ts, features-block.test.tsx, files-section.full.test.tsx, git-operations-block.test.tsx, github-repository-picker.test.tsx, github-repository-words.full.test.ts, off-board-task-status.test.tsx, onboarding-block.test.tsx, project-details-step.test.tsx, project-item-line.test.ts, project-page.test.tsx, project-space-block.test.tsx, remote-needs-words.full.test.ts, run-environment-block.test.tsx, server-values-draft.full.test.ts, shared-cache-block.test.tsx, skills-block.full.test.tsx, test-instances-block.test.tsx, test-target-words.full.test.ts, test-targets-block.test.tsx, workstation-commands-block.test.tsx

### actions/

- `action-editor-dialog.tsx`: ActionEditorDialog
- `action-history.tsx`: ActionHistory
- `action-parts.tsx`: ActionRunsLine, LeavesTheWorkstationBadge, ActionTools, ActionWarnings
- `action-run-log-window.tsx`: ActionRunLogWindow
- `action-run-parts.tsx`: ActionRunStateBadge, RunActionButton
- `action-run-words.ts`: runsOf, lastRunOf, isRunning, NOT_RUN_YET, RunStateWords, runStateWords, ranFromWords, agoWords, lastRunLine, runningAlreadyWords, startedByWords, tookWords, runWindowTitle, readingWords, startedToast, stoppedToast, DIDNT_START, DIDNT_STOP, fixedToBaseWords, confirmWords, confirmButtonWords, removeRunningWords, HISTORY_EMPTY, HISTORY_FOOT, logTitle, sourceOf, moreUnderActionsWords, NO_ACTIONS_TILE
- `action-words.ts`: ActionDraft, NEW_ACTION_DRAFT, actionDraftOf, withKind, editedActionOf, keptAction, actionsWith, actionSetByWords, NEEDS_RUN_ENVIRONMENT_TO_RUN, needsRunEnvironmentToRun, ActionContext, actionWarnings, undeclaredInputWords
- `actions.fixtures.ts`: PROJECT, BUILD, INSTALL, RELEASE, GONE_TARGET, ANDROID, PIXEL, ON_PIXEL, WORKFLOWS, aRun, uuid
- `project-actions-section.tsx`: ProjectActionsSection
- `run-window.tsx`: RunWindow
- Tests: action-runs.test.tsx, project-actions-section.test.tsx

### installed-apps/

- `add-installed-app-dialog.tsx`: AddInstalledAppDialog, MarkField
- `change-buttons.tsx`: ChangeButtons
- `change-dialogs.tsx`: ChangeDialog, useWithoutBackupStep
- `change-installed-app-dialogs.tsx`: ChangeInstalledAppDialog, RemoveInstalledAppDialog
- `command-box.tsx`: CommandBox
- `command-draft.ts`: TIME_UNITS, TimeUnit, TextsDraft, CommandDraft, commandDraftOf, savedCommandOf, textsOf, statusFieldsOf, commandChangeOf
- `command-editor.tsx`: CommandEditor, Chip
- `commands-tab.tsx`: InstalledAppCommandsTab
- `full-access-cards.tsx`: FULL_ACCESS_ANCHOR, FullAccessCards
- `full-access-dialogs.tsx`: TurnOnFullAccessDialog, FullAccessOffDialog, FullAccessRemoval
- `get-it-running.tsx`: GetItRunning
- `installed-app-context.ts`: OpenInstalledAppContext, useOpenInstalledApp
- `installed-app-note.tsx`: InstalledAppNote, ReachedNotes
- `installed-app-page.tsx`: InstalledAppPage
- `installed-app-words.ts`: ADD_AN_INSTALLED_APP, READ_AGAIN, SHOW_THE_SETUP_COMMAND, FIRE_ALARM_ON, OPERATIONS, RUN_KINDS, operationLabel, operationIcon, RUN_AS_WORDS, installedAppsOf, timeLimitWords, tookWords, outOfDateWords, inWords, setupBadge, needsSetup, isNew, runTheSetupWords
- `installed-apps-section.tsx`: ProjectInstalledAppsSection
- `installed-apps.fixtures.tsx`: APP_ID, APP_PATH, ADA, APP, summaryOf, aStatusRun, recordOf, openTab, THE_APP_CHANGES, openChangingTab, heldAnswer, press, typedInto, areaIn, bodySent
- `logs-tab.tsx`: InstalledAppLogsTab
- `masked-output.tsx`: OutputMark, MaskedOutput
- `notes-tab.tsx`: InstalledAppNotesTab
- `open-proposals.tsx`: OpenProposals
- `overview-tab.tsx`: InstalledAppOverviewTab
- `permission-words.ts`: levelName, samePermissions, isSeenByAgents, mattersMostWords, agentsReachWords, comesToWords, CallOutcomeShown, callOutcomeOf
- `permissions-tab.tsx`: InstalledAppPermissionsTab
- `record-list.tsx`: RecordNarrowing, RecordList
- `record-tab.tsx`: RECORD_FOOT, InstalledAppRecordTab
- `record-words.ts`: RECORD_SHOWS, resultBadge, RecordLine, recordLinesOf, readingsLabel, authorWords, starterWords, byWords, neverRan, versionChangeWords, runTitle
- `removed-installed-apps.tsx`: RemovedInstalledApps
- `run-window.tsx`: RunWindow, RunDetails
- `saved-meanwhile-note.tsx`: SavedMeanwhileNote
- `server-setup-tab.tsx`: InstalledAppServerSetupTab
- `texts-to-hide-card.tsx`: TextsToHideCard
- `tools-reading-card.tsx`: ToolsReadingCard
- `use-changes.ts`: NO_COMMAND_YET, heldByItsCommand, useHeldChanges, ChangeToStart, useStartChange
- `use-readings.ts`: useReadIfOld, useHeldByFireAlarm, useHeldConnection, NewestReadingShown, useNewestReading
- Tests: installed-app-changes.test.tsx, installed-app-full-access.test.tsx, installed-app-overview.full.test.tsx, installed-app-page.test.tsx, installed-app-permissions.test.tsx, installed-apps.test.tsx, tools-reading-card.test.tsx

### issues/

- `github-issues-block.tsx`: GitHubIssuesBlock
- Tests: github-issues-block.test.tsx

### overview/

- `actions-tile.tsx`: ActionsTile
- `code-host-tiles.tsx`: CiTile, PullRequestsTile, RemoteSignInTile
- `environment-tiles.tsx`: TestInstancesTile, EnvironmentTile
- `installed-apps-tile.tsx`: InstalledAppsTile
- `overview-lanes.ts`: THREE_LANES_FROM_PX, TWO_LANES_FROM_PX, LaneCount, OverviewTileKey, OverviewLanes, OVERVIEW_LANES, laneCountOf, useLaneCount
- `overview-section.tsx`: lanesOf, ProjectOverviewSection, ProjectOverview
- `overview-tile.tsx`: TileReading, OverviewTile, TileEmpty, useNarrowToProject
- `overview-words.ts`: OverviewInitiative, initiativesOfProject, newIdeasOfProject, activeTestInstances, NewestCiRuns, newestCiRuns, ACTIVITY_DAYS, ACTIVITY_LINES, ActivityLine, activityLines, ACTIVITY_LEADS, SettingChangeWords, settingChangeWords, firstFailedStep, RemoteSignIn, remoteSignIn
- `overview.fixtures.ts`: NOW, PROJECT, uuid, hoursAgo, aSettingChange, aGitOperation, aTask, anIdea, anInitiative, aCiRun, aPullRequest, anInstance
- `routines-tile.tsx`: RoutinesTile
- `work-record-tiles.tsx`: InitiativesTile, IdeasTile, RecentActivityTile
- Tests: overview-section.test.tsx, overview-words.test.ts

### pipelines/

- `add-project-pipeline-dialog.tsx`: AddProjectPipelineDialog
- `default-pipeline-block.tsx`: DefaultPipelineBlock, SAME_AS_EVERY_TASK
- `pipeline-for-publishing-a-branch-block.tsx`: PipelineForPublishingABranchBlock
- `project-pipeline-form.tsx`: ProjectPipelineForm
- `project-pipeline-list.tsx`: ProjectPipelineList
- `project-pipelines-section.tsx`: ProjectPipelinesSection
- Tests: add-project-pipeline-dialog.test.tsx, default-pipeline-block.test.tsx, pipeline-for-publishing-a-branch-block.test.tsx, project-pipeline-form.full.test.tsx

### repository-files/

- `last-folder.ts`: LAST_FOLDER_STORAGE_KEY, lastFolder, rememberFolder
- `repository-file-browser.tsx`: RepositoryFile, RepositoryFileBrowser
- `repository-file-window.tsx`: RepositoryFileWindow
- `repository-tree.tsx`: RepositoryEntryKind, RepositoryTree
- Tests: repository-file-window.full.test.tsx, repository-tree.full.test.tsx

### routines/

- `open-routine.tsx`: OpenRoutine
- `project-routines-section.tsx`: ProjectRoutinesSection
- `routine-draft.ts`: RoutineDraft, NEW_ROUTINE_DRAFT, routineDraftOf, scheduleOf, routineFieldsOf, changedFieldsOf, losesConfirmation, MONTH_DAY_CHOICES, EVERY_WEEKS_CHOICES, EVERY_MONTHS_CHOICES
- `routine-editor-dialog.tsx`: RoutineEditorDialog
- `routine-parts.tsx`: RoutineSwitch, RoutineStandingBadge, LastResultBadge, RunResultBadge, RoutineProblems
- `routine-run-words.ts`: NOT_RUN_YET, NEWEST_RUNS_KEPT, RUN_RESULT_WORDS, runName, runDueWords, runCostWords, runReasons, publishedAs, FINDING_HOW_WORDS, findingCountsWords, nextLooksFromWords, RunsRow, runsRowsOf, whyNotRunNow, ranNowToast
- `routine-runs.tsx`: RunNow, OpenTaskLine, RoutineRuns
- `routine-words.ts`: NO_ROUTINES, ROUTINES_NOTE, READ_THEN_CONFIRM, AUTO_MODE_ON_NOTE, NO_ENGINE, PUBLISHING_WORDS, weekdayMomentWords, dueWords, nextDueLine, lacksWhatConfirmCovers, capStandingWords, NO_ROUTINES_TILE, moreUnderRoutinesWords, nextDueFirst
- `routines.fixtures.ts`: aRoutine, aRoutineRun, NOT_CONFIRMED
- Tests: project-routines-section.test.tsx, routine-draft.test.ts, routine-run-words.test.ts, routine-subject-link.test.tsx, routine-words.test.ts
