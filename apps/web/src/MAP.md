# Web app: map

## Owns

- The shell (`shell/`): rail (`rail.tsx`, `rail-store.ts`), top bar, status strip (`status-strip.tsx`, `strip-figure.tsx`), side panels (Needs you, Activity, conversation drawer), chat drawer (`shell/chat/`), toasts, `RootLayout` (sign-in, first-run setup, Test instance banner).
- The phone's shell: `surfaces.ts` (one list of the surfaces, each a tab or in More), `tab-bar.tsx`, `more-sheet.tsx`, `section-sheet.tsx`, `figures-sheet.tsx`.
- Shared kits (a surface never imports another): the Work kit with the Publish a branch window (`shell/work/`), the Pipelines kit and flow editor (`shell/pipelines/`, `flow/`, `flow-routes/`).
- The page bridge (`shell/page-bridge/`, `api/page-bridge.ts`): the Share this tab button, the console and network collectors (`main.tsx`) and the readers that answer the service's requests (spec 2.16). Redaction (`redaction.ts`) runs on the page, before anything is sent.
- Files spaces: the picker (`shell/files-space-picker/`, a step taking its Dialog's window with `step.takesWindow`), link chips (`shell/attachments/`), file Mentions, search's Files group.
- One document window and HTML preview (`document-window.tsx`, `HtmlPreviewWindow`).
- Also shared: `shelf-tools/` (windows a tool or its Notification opens), Files space uploads, Branch picker, `ProjectPicker`, conversation views and cards, `FoldedList`, Notifications, Attachments, mentions, commands, Sub-agents and Processes, Activity, devices, test instances, issues, Markdown, Installed app marks.
- A surface's sections (`WORK_SECTIONS`, `PEOPLE_SECTIONS`, `STATS_SECTIONS`; Work's counts in `shell/work/`): one list each for the rail, the section sheet and the pages.
- `api/`: one file per service module (fetch functions and query keys), `api-client.ts` (`callOfficeAction`, `SignedOut`), `event-stream.ts` (web events to query refreshes, `subscribeToThread`), `pages.ts` (paged lists), `device-relay.ts` and `device-transports/`.

## Talks to

- The service only through `api/` and `@the-office/contracts`; components from `@the-office/ui` (never `design-system/` directly).
- Layers are enforced by `tools/lint-rules/src/web-layers.ts`; `shell-consumers.ts` fails `npm run lint` on a shell file one surface alone uses: move it there.
- Each surface has its own map in `surfaces/<surface>/MAP.md`.

## Traps

- The router's `Link` sets `aria-current` on every page under its path; lists of sections use `CurrentLink`.
- `public/` is served signed out; `npm run app-icons` draws its icons. Favicons follow the OS.
- Text with a time mark (queue reasons, start check waits, refusals, a run's `outcome.error`, `standInFor.reason`, stand-in switch `words`) is shown through `timeMarkWords` (`shell/time.ts`; `RefusalAlert` does it).
- Call a new action on a record with `callOfficeAction`.
- Signed out is learned only from a 401 (`SignedOut`, `sendToSignIn`); the event stream starts only once `GET /account` answered (`useConnectedEventStream`), and close code 4401 stops it.
- `read-gate.ts` holds reads until the stream first subscribes, by the queries' default `persister` (give no query its own); `SignedIn`'s queries stay above `useConnectedEventStream`, or they wait.
- `RootLayout` chooses bare vs shell by the matches shown, never the location; routes stay the root's children (the Open page's route ids expect it).
- Every event handler reads with `safeParse` (`readEvent`); each cache update, invalidation and listener runs apart; `project.git-state-operation` refreshes its Project's operations and, with a Task id, its History by literal key (`work.ts` imports `projects.ts`). An unreadable answer is `UnreadableAnswer`, never retried.
- `zod-without-eval.ts` stays `main.tsx`'s first import: the CSP allows no `eval`.
- Thread-scoped streams (Sub-agent messages, Process output) catch up by sequence (`catch-up.ts`, `useCaughtUpStream`): subscribe, read on `onSubscribed`, apply after `lastSequence`. Name no variable `process`. Only `subscribeToThread` gets a thread-scoped type; tests give `ThreadEventsContext` their own.
- Markdown copy reads the rendered DOM (`data-heading`, a chip's `data-markdown-href`, a drawn part's `data-drawn-part`; buttons dropped); a new rendering must carry them. Only `AnswerText` draws `drawn` blocks.
- The flow canvas is scaled by a transform: a measure or pointer divides by drawn width over `offsetWidth`; anything drawn over the page goes to the body. Full screen moves the element to the body and leaves on Escape first. A pressable ≤N× mark is left out of the pan, or the press pans. Pinch: `useViewGestures`.
- Anything that animates forever runs on `transform`/`opacity` in a box with `contain: paint`; `.shell-main` stays opaque. Restyle `.live-dot` only through its variables.
- Anything that animates forever also sets `animation-play-state: var(--endless-play-state)` after its `animation` (a test checks): `useMotionWhenSeen` pauses them while the tab is hidden or unfocused. The design system's inline ones are covered in `packages/ui/src/styles.css`; the status strip has none.
- The floating menu's items are `menuitem`s: e2e tests use `getByRole("menuitem")`.
- The chat drawer's place lives in session storage (`chat-store.ts`), not the address; `?chat=…&thread=…` is a way in, taken out as it opens. All go through `open`.
- Pages lay out by the `page` container, or `whole-page` where a pane is its own `page`; only what is on the body uses `@media`.
- Images pasted in a message box go to the box's own `paste` handler (never doubling a dialog's `usePastedFiles`); a paste with text stays text. Every content address comes from `useAttachmentContentUrl` (`?copy=N`) after `attachment.replaced`.
- Removing Attachments: only the signed-in user's own (`useAttachmentAuthors().isYours`); the gallery, chips and dialogs offer selection or Remove only when a record's own list passes `selection` / `removal` (never in a Gate window, Stage run or Decision card).
- `SeenWatcher` uses the global `setTimeout` (tests' fake timers reach it); the Activity feed keeps the items it showed for the visit (`useItemsThisVisit`).
- On a phone `useOnScreenKeyboard` (`shell/on-screen-keyboard.ts`) sets `data-keyboard="open"` on `<html>` while focus is in a text field, and `--keyboard-inset` (what the keyboard covers, 0 when closed); drawers end at the inset, and the Tab bar and the Conversation button hide under `html[data-keyboard]`.
- The chat composer isn't autofocused on a phone; a press on the message box raises the keyboard, on `.message-list` hides it.
- `useChat().close` goes back through `useBackCloses`; `closeToShowPage` (links that leave the drawer) doesn't. The conversation drawer's `closeByUser` goes back, `close` doesn't.
- The device relay's `writable()` backpressure must be awaited before reading the device again; serial stamped changes re-anchor each time (`MonotonicClock`); register test transports on top (`registerDeviceTransport` stacks).
- `api/appearance-ids.test.ts` holds contracts' appearance ids equal to `packages/ui`'s.
- Anything new sized to the window takes `--test-instance-banner-height` off `100dvh`.
- Phone means `@media (max-width: 600px)` on the body: CSS shows the rail or the tab bar; jsdom sees both.
- A Sheet never holds a `role="menu"` or `menuitem`: `menuIsOpen()` treats any `[role="menu"]` as an open menu, and Escape stops working.
- The Chat tab and the Chat button both carry `data-chat-opener`; `focusChatOpener()` returns focus to the one on screen.
- jsdom runs `*.test.tsx` and a `.test.ts` opening `// @vitest-environment jsdom`; it has `matchMedia`, not tabs' inline styles (read words without `shownText`).
- History, one entry per layer (window, step, Sheet, panel, Search): copy `history.state` and add the layer id, never overwrite it (the chat drawers use the same).
- Only a user close (×, Close, Esc, press outside) goes back, and only when the layer's entry is on top; a parent's close (Submit, a link) only clears its marker with a replace; a `replace` never closes a layer.
- `useBackCloses` and `BackClosesProvider` are in `@the-office/ui`; the shell provides `browserHistoryLayers(() => router.history.flush())`: the router queues its push, and a layer's `replaceState` landing first leaves it on the old page. Layers use raw `pushState`.
- The phone strip is chosen by `usePhone()` (a hook, not CSS): both rows would duplicate button names.
- Anything fixed above the tab bar is offset by `--shell-tab-bar-height`.
- Side panels: opening marks its history entry (`shellPanelEntry` state); × goes back when that entry is current, else replaces (`useShellPanel`).
- Words more than one surface draws live in the shell. Tests sign in with `shell/user.fixtures.ts`'s `signIn`; `shell/page.fixtures.tsx` opens a page with the service stubbed.
- A `SectionLayout` folds on a phone: give it `showingOpen` and `back`, the top bar's Back (a page's own `parent` wins). As a `side-column` it pads the page (`--section-page-padding`); `.shell-main` must be a size container.
- `DataTable`'s `narrow`: `stacked-rows` in Settings and Account, `own-box` elsewhere.

## Spec

- [4 UX direction](../../../docs/spec/4-ux-direction.md), [4.1 UI rules](../../../docs/spec/4.1-ui-rules.md), [screens/shell.md](../../../docs/spec/screens/shell.md), [screens/decision-card.md](../../../docs/spec/screens/decision-card.md), [screens/thread.md](../../../docs/spec/screens/thread.md)
- [screens/activity.md](../../../docs/spec/screens/activity.md), [screens/pipeline-flow-editor.md](../../../docs/spec/screens/pipeline-flow-editor.md), [2.4 Conversations](../../../docs/spec/2.4-conversations.md), [2.10 Users and signing in](../../../docs/spec/2.10-users-and-signing-in.md)
- [2.9 Sub-agents and Processes](../../../docs/spec/2.9-sub-agents-and-processes.md), [2.13 Connected devices](../../../docs/spec/2.13-connected-devices.md), [2.12 Test instances](../../../docs/spec/2.12-test-instances.md), [2.7 Notifications](../../../docs/spec/2.7-notifications.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Files

### ./

- `app.tsx`: App
- `main.tsx`
- `router.tsx`: OverPageSearch, SignInSearch, LinkedIdentitiesSearch, IdeasSearch, DaysSearch, InitiativeSearch, TestInstanceSearch, ActionRunSearch, InstalledAppSearch, TaskSearch, HireSearch, OpenToolSearch, StatsSearch, SystemHealthSearch, OfficeIdentitySearch, PromptTemplatesSearch, FirstRunSetupSearch, router, OfficeRouter
- `signed-out.ts`: officeQueryClient, sendToSignIn
- `zod-without-eval.ts`
- Tests: app.test.tsx, endless-animations.test.ts, first-run-setup.test.tsx, page-opening.test.tsx

### api/

- `action-runs.ts`: actionRunQueries, startActionRun, stopActionRun, readActionRunLog, changeActionSettings, ACTION_RUN_CHANGED, actionRunEventInvalidations
- `actions.ts`: actionQueries, saveActions, useSaveActions
- `activity.ts`: activityQueries, activityEventInvalidations
- `api-client.ts`: ApiError, SignedOut, RefusedAs, UnreadableAnswer, shouldRetry, getFromApi, DownloadedFile, getFileFromApi, sendToApi, deleteFromApiReturning, callOfficeAction, sendFileToApi, putBytesToApi, sendToApiWithNoAnswer, sendToApiRefusedAs, sendToApiWithNoAnswerRefusedAs, deleteFromApi
- `attachment-copies.ts`: AttachmentCopies, attachmentCopiesOf
- `branch-deletions.ts`: BranchOwnerRef, branchQueries, deleteBranch
- `build-caches.ts`: buildCacheQuery, clearBuildCache
- `ci-runs.ts`: ciRunQueries, refreshCiRuns, rerunCiRun, startWorkflow, ciRunEventInvalidations
- `conversations.ts`: threadQueries, readSubAgentMessages, readProcessOutput, sizeThresholdQuery, changeSizeThreshold, stageContextLimitsQuery, changeStageContextLimits, drawnPartsSettingQuery, changeDrawnPartsSetting, officeInstructionsQuery, changeOfficeInstructions, decisionQueries, proposalQueries, applyProposal, declineProposal, fireAlarmLiftsQuery, liftTheAlarm, takeTheLiftBack, startChatThread, openPersonsThread, sendMessage, uploadMessageImage, renameThread, chooseContextOverride, allowChanges, markThreadSeen, switchChangesOff, answerDecision, stopThread, deleteChatThreads, threadEventInvalidations, threadEventCacheUpdates, withLaterMessages, dropDeletedThreads, homeThreadsKey
- `days.ts`: dayQueries, isTodaysQuery, invalidateToday, useDayLiveUpdates
- `deleted-threads.ts`: rememberDeletedThreads, useThreadDeleted
- `device-relay.ts`: DeviceRelaySink, DeviceTransport, RequestedDevice, UsbDeviceKind, DeviceTransportProvider, registerDeviceTransport, deviceTransportProviders, subscribeToDeviceTransports, DeviceRelayState, DeviceRelay, DeviceRelayOptions, RELAY_HIGH_WATER_BYTES, RELAY_LOW_WATER_BYTES, openDeviceRelay
- `devices.ts`: deviceQueries, changeAndroidEmulatorSettings, addProjectDevice, changeProjectDevice, pairProjectDevice, removeProjectDevice, lendProjectDevice, connectDevice, pairWirelessDevice, usePairWirelessDevice, disconnectDevice, startEmulator, shutDownEmulator, connectRefusalOf, connectRefusalWords, deviceEventInvalidations, androidEmulatorEventInvalidations, projectDeviceEventInvalidations
- `emulator-screen.ts`: EmulatorScreenWatcher, EmulatorScreenOptions, watchEmulatorScreen
- `engine.ts`: engineSettingsQuery, addEngine, changeEngine, changeEngineSettings, placeStandInEngine, removeStandInEngine, engineRemovalQuery, removeEngine, engineAccountQuery, startEngineSignIn, enterEngineSignInCode, pasteEngineToken, setEngineApiKey, refreshEngineModels, signOutOfEngine, useEngineAccountChanged, engineEventInvalidations, engineEventCacheUpdates
- `event-stream-provider.fixtures.tsx`: FakeWebSocket
- `event-stream-provider.tsx`: EventInvalidations, EventCacheUpdates, readEvent, ThreadEvents, ThreadEventsContext, EventStreamProvider, useOfficeEvent, useThreadEvents, useConnectedEventStream, useEventStreamStatus, useEventStreamSubscriptions, useWebAppUpdated
- `event-stream.ts`: EventStreamStatus, EventStreamOptions, ThreadSubscription, SIGNED_OUT_CLOSE_CODE, RECONNECT_DELAYS_MS, EventStream
- `experiment-keys.ts`: EXPERIMENTS, EXPERIMENT_TRIES, EXPERIMENT_TRY
- `experiments.ts`: ExperimentOutputQuery, experimentQueries, createExperiment, changeExperiment, copyExperiment, startExperiment, stopExperiment, createTaskFromTry, goOnPastUsageCap, removeExperiment, saveFinalCheck, removeFinalCheck, runFinalCheck, stopFinalCheck, useExperimentChange, experimentEventInvalidations
- `files.ts`: FolderAddress, ROOT_FOLDER, FilesSpaceNarrowing, filesSpaceQueries, fileContentUrl, binItemContentUrl, zipUrl, beginUpload, sendUploadPart, readUpload, completeUpload, abortUpload, makeFolder, saveAttachmentToFilesSpace, Transfer, moveEntry, copyEntry, deleteEntry, restoreFromBin, writeFile, deleteForGood, emptyBin, rescan, tryConnectionAgain, addFilesSpace, renameFilesSpace, changeFilesSpaceStorage, cancelFilesSpaceCopy, removeFilesSpace, setFilesSpaceSettings, setProjectSpace, filesSpaceEventInvalidations
- `github.ts`: gitHubQueries, gitHubAppManifestForm, startGitHubSignIn, checkGitHubPermissions, signOutOfGitHub, gitHubEventInvalidations
- `google-client.ts`: GOOGLE_CLIENT, googleClientQueries, saveGoogleClient, removeGoogleClient
- `installed-apps.ts`: INSTALLED_APPS, installedAppQueries, addInstalledApp, changeInstalledApp, removeInstalledApp, changeInstalledAppCommand, changeInstalledAppPermissions, checkFullAccess, turnOffFullAccess, changeInstalledAppNotes, addTextToHide, removeTextToHide, replaceInstalledAppKey, checkInstalledAppSetup, readInstalledApp, startInstalledAppChange, askForInstalledAppCommands, useTakeAnsweredInstalledApp, installedAppEventInvalidations
- `linked-identities.ts`: LINKED_IDENTITIES, linkedIdentityQueries, continueWith, startLinking, unlinkIdentity
- `live-view.ts`: liveViewQueries, liveViewEventCacheUpdates
- `mcp-servers.ts`: mcpServerQueries, addMcpServer, readPastedConfig, changeMcpServer, changeMcpServerState, assignMcpServer, removeMcpServer, mcpServerEventInvalidations
- `notifications.ts`: nowQueries, notificationQueries, muteTool, unmuteTool, markToolMessageOpened, setTiming, setRoutingChannel, resetRouting, reportActivity, notificationEventCacheUpdates
- `off-board-tasks.ts`: OFF_BOARD_TASKS, offBoardTaskQueries, startOnboard
- `office-identity.ts`: officeIdentityQueries, regenerateSshKey, scanHost, confirmFingerprint
- `office-updates.ts`: officeUpdateQueries, checkForUpdates, scheduleOfficeUpdate, cancelOfficeUpdate, scheduleOfficeRestart, cancelOfficeRestart, OFFICE_UPDATE_LOG_URL, officeUpdateEventInvalidations
- `openid-connect-provider.ts`: OPENID_CONNECT_PROVIDER, openIdConnectProviderQueries, saveOpenIdConnectProvider, removeOpenIdConnectProvider
- `page-bridge.ts`: SHARED_TAB_STORAGE_KEY, sharedTabQueries, SHARED_TAB_CHANGED, sharedTabEventInvalidations, thisTabsShareId, ThisTabsConnectionState, thisTabsConnectionState, subscribeToThisTabsShare, shareThisTab, stopSharingThisTab, forgetThisTabsShare, PageBridgeOptions, PageBridgeConnection
- `pages.ts`: pagedQueryOptions, rowsOf, totalOf, changeRows
- `passkeys.ts`: PASSKEYS, passkeyQueries, startAddingPasskey, addPasskey, renamePasskey, removePasskey, startPasskeySignIn, signInWithPasskey
- `people.ts`: ENGINE_CASCADE, taskEngineCascadeKey, DUTIES, roleQueries, roleCardQueries, dutyQueries, changeDuty, hire, changeRoleCard, filledRoleKeys, letGoOfPerson, hirePersonBack, uploadAvatar, removeAvatar, avatarAddress, addMemoryNote, deleteMemoryNote, clearMemory, roleEventInvalidations
- `pipeline-keys.ts`: PIPELINES_KEY, PROJECT_PIPELINES_KEY, STAGE_TEMPLATES_KEY, staleStaffing
- `pipelines.ts`: pipelineQueries, standInChoiceQueries, projectPipelineQueries, stageTemplateQueries, STAGE_RUN_ENDED, readStageRunLiveOutput, refreshPipelineList, refreshStageTemplateList, addPipeline, duplicatePipeline, savePipeline, removePipeline, addProjectPipeline, saveProjectPipeline, removeProjectPipeline, addStageTemplate, saveStageTemplate, removeStageTemplate, applyStageTemplateEdit, editTaskStages, continueAtGate, sendBackFromGate, dropAtGate, switchToStandIn, pipelineEventInvalidations
- `projects.ts`: ISSUE_LINKS, OPEN_ISSUES, REMOTE_NEEDS, RUN_ENVIRONMENTS, TEST_TARGETS_SET_UPS, projectQueries, taskChangesKey, addProject, startRepositoryClone, changeInstallCommand, changeBeforePublishingCommand, changeAfterPublishingCommand, addCommand, changeCommand, removeCommand, changeInstallInputs, saveEnvironment, startEnvironmentCheck, changePublishingMode, changeDeleteMergedBranches, changeAskWhenNotReportedMet, changeRunEnvironment, setUpRunEnvironment, changeAndroidVersion, renameProject, changeMark, changeProjectLimit, ProjectImageVersion, uploadProjectImage, chooseProjectImage, removeProjectImage, projectImageAddress, changeDefaultPipeline, changePipelineForPublishingABranch, changeKindDefaultPipeline, changeIssueSettings, changeCiFailureSettings, changeFeatures, importIssues, changeProjectEngine, useProjectStandInEngines, placeProjectStandInEngine, removeProjectStandInEngine, changeUseProjectSkills, changeProjectSkillUse, changeProjectServerValues, saveTestTargets, askTestTargetsChat, projectEventInvalidations, repositoryCloneEventInvalidations, repositoryFileAddress
- `prompt-templates.ts`: PROMPT_TEMPLATES, promptTemplateQueries, savePromptTemplate, resetPromptTemplate, promptTemplateEventInvalidations
- `publish-a-branch.ts`: publishBranchQueries, readPublishBranchChoicesAgain, publishBranch
- `pull-requests.ts`: pullRequestQueries, refreshPullRequests, mergePullRequest, closePullRequest, pullRequestRefusalOf, pullRequestEventInvalidations
- `read-gate.ts`: READS_WAIT_AT_MOST_MS, ReadGate, throughReadGate
- `roadmaps.ts`: ROADMAPS, roadmapQueries, useRoadmaps, roadmapHolding, useRoadmapHolding, createRoadmap, changeRoadmap, archiveRoadmap, restoreRoadmap, addToRoadmap, takeOutOfRoadmap
- `routine-keys.ts`: ROUTINES
- `routines.ts`: routineQueries, addRoutine, changeRoutine, switchRoutine, confirmRoutine, runRoutineNow, removeRoutine, useRoutineChange, routineEventInvalidations
- `run-environments.ts`: runEnvironmentOfficeLimitsQuery, runEnvironmentsInUseQuery, changeRunEnvironmentOfficeLimits, runEnvironmentEventInvalidations
- `servers.ts`: serverQueries, addServer, changeServer, removeServer, confirmServerHostKey, testServerConnection, testStaleServerConnections, useTakeAnsweredServer, serverEventInvalidations
- `shared-caches.ts`: sharedCacheQuery, changeSharedCache, fillSharedCache, clearSharedCache, sharedCacheEventInvalidations
- `shelf-tools-folder.ts`: shelfToolsFolderQueries, SHELF_TOOL_FOLDER_READS, chooseShelfToolsFolder, moveTheRestOfShelfToolFolders, cancelShelfToolFoldersMove, removeShelfToolLeftover, shelfToolFoldersEventInvalidations
- `shelf-tools.ts`: SHELF_TOOLS, SHELF_TOOLS_OWN_FILES, SHELF_TOOL_DATA_CHANGED, shelfToolQueries, switchOnShelfTool, startBackgroundAgain, giveShelfToolAccess, setShelfToolProjects, setShelfToolInstalledApps, setShelfToolPeople, setShelfToolTokenLimit, setShelfToolSites, setShelfToolSecret, removeShelfToolSecret, setShelfToolSchedule, startReviewedShelfToolVersion, keepShelfToolVersionUnused, downloadShelfToolValues, clearShelfToolData, bringBackShelfToolDataCopy, makeShelfToolFolder, readShelfToolFileToOpen, callForShelfTool, answerShelfToolRequest, deleteShelfToolForGood, openShelfToolPage, closeShelfToolPage, shelfToolEventInvalidations
- `skills.ts`: skillQueries, writeSkill, uploadSkill, editSkill, uploadSkillVersion, changeSkillState, changeSkillEveryone, assignSkill, removeSkill, skillEventInvalidations, skillEventCacheUpdates
- `telemetry.ts`: TELEMETRY_SETTINGS, BASIC_STATS, BASIC_STATS_REFRESH_MS, FULL_STATS, FULL_STATS_STARTING_REFRESH_MS, STATS_ESTIMATES, SYSTEM_HEALTH, SYSTEM_HEALTH_HOUR_REFRESH_MS, SYSTEM_HEALTH_TIMEOUT_MS, FILES_SPACES_HEALTH, statsQueries, telemetryQueries, saveTelemetry, startBundledGrafana, checkGrafana
- `test-instances.ts`: testInstanceQueries, launchTestInstance, launchOnBranch, stopTestInstance, removeTestInstance, removeEndedTestInstances, openTestInstance, testBuildFileAddress, linkTestBuildFile, readTestInstanceLog, changeTestInstanceSettings, TEST_INSTANCE_CHANGED, testInstanceEventInvalidations
- `users.ts`: ACCOUNT, USERS, FIRST_RUN_SETUP, userQueries, userEventInvalidations, addUser, newOneTimePassword, removeUser, setFirstPassword, changeProfile, changePassword, saveAppearance, createFirstUser, closeFirstRunSetup, signInWithPassword, signInWithCode, setUpAuthenticator, confirmAuthenticator, turnOffAuthenticator, makeNewRecoveryCodes, signOut, signOutDevice, SIGN_IN_PATH, SIGN_IN_CODE_PATH, returnPathOf
- `work.ts`: TASKS, PERSON_TASKS, ATTACHMENTS, FIRE_ALARM, ideaQueries, waitQueries, ArchiveAsked, initiativeQueries, officeWideLimitQuery, changeOfficeWideLimit, archivePeriodQuery, changeArchivePeriod, autoModeQuery, usageSettingsQuery, usageTodayQuery, changeUsageMeasure, changeEngineCaps, soundTheAlarm, giveTheAllClear, savedViewsQuery, saveView, removeView, dropReasonQueries, addDropReason, renameDropReason, removeDropReason, searchQuery, taskQueries, EveryTask, useEveryTask, onboardingsQuery, attachmentQueries, SHOWN_TEXT_LIMIT, ShownText, captureIdea, editIdea, shapeIdea, planIdea, shapeIntoInitiative, startShapingThread, planInitiative, planInitiativeWith, startReadyTasks, confirmInitiative, initiativeBackToShaping, pauseInitiative, resumeInitiative, dropInitiative, archiveInitiative, restoreInitiative, writeInitiativeOutcome, setInitiativePipelines, addTaskToInitiative, dropIdea, restoreIdea, createTask, changePriority, tickCheckYourself, openBugTaskFromStatement, chooseTargetBranch, changeKind, changeCausedBy, changeFoundInVersion, changeTags, placeTask, changeTitle, changeDescription, changeCommitMessage, changeTaskEngine, setTaskAutoMode, setInitiativeAutoMode, changeInitiativeEngine, planTask, moveBackToBacklog, makeAPlan, PlanSaving, savePlan, confirmPlan, saveDefinitionOfDone, confirmDefinitionOfDone, setPipeline, addDependency, removeDependency, addWait, removeWait, addToInitiative, takeOutOfInitiative, markReady, startTask, resolveConflicts, takeOutOfQueue, moveUpInQueue, moveToTopOfQueue, moveInQueue, pauseTask, parkTask, unparkTask, stopTask, resumeTask, restartTask, startTaskOver, reopenTask, moveTask, dropTask, archiveTask, restoreTask, addLink, FilesSpaceAttachmentOwner, addFilesSpaceLinks, addFilesSpaceCopies, addFile, removeAttachments, attachmentContentUrl, workEventInvalidations, workEventCacheUpdates
- `workstation.ts`: WORKSTATION_REFRESH_MS, workstationQueries
- Tests: api-client.test.ts, appearance-ids.test.ts, conversations-deleted.test.ts, conversations.full.test.ts, days.test.ts, device-relay.test.ts, devices.test.ts, emulator-screen.test.ts, engine.full.test.ts, event-stream-provider.full.test.tsx, event-stream-provider.test.tsx, event-stream.full.test.ts, notifications.test.ts, projects.full.test.ts, routines.test.ts, skills.full.test.ts, users.full.test.ts

### api/device-transports/

- `serial-usb.ts`: SERIAL_PORT_BUSY, DEFAULT_SERIAL_SETTINGS, MonotonicClock, NEEDS_WEB_SERIAL, NEEDS_SECURE_CONTEXT, serialUsbTransport, serialUsbIdsOfKey, serialReopenFailedWords, serialBoardName, serialDeviceKey
- `web-serial.d.ts`
- Tests: serial-usb.test.ts

### shell/

- `account-appearance.tsx`: adoptAccountAppearance, AccountAppearance
- `action-words.ts`: ACTION_KIND_LABELS, ACTION_FIELD_LABELS, ACTION_FIELDS, minutesWords, actionSettingsWords, actionFieldWords, leavesTheWorkstationWords
- `ask-about-server.fixtures.ts`: serversLookedAfterBy
- `ask-about-server.tsx`: mentionOfServer, mentionOfInstalledApp, AskAboutServerButton
- `ask-devops.tsx`: AskDevopsButton, useDevops, useAskDevops
- `authority.fixtures.ts`: NEVER_EVERYWHERE, AUTHORITY_AREAS
- `block-loader.tsx`: BlockLoaderShape, BlockLoaderProps, BlockLoader, BlockRead, BlockLoaderOrProblem
- `brand-tone.ts`: useBrandTone
- `card-parts.tsx`: CardTitle, SavesCaption, CardProblem
- `ci-run-status-words.ts`: CI_RUN_STATUS_WORDS
- `code-answer-field.tsx`: CodeAnswerDraft, NO_CODE_ANSWER, codeAnswerOf, CodeAnswerField, CodeRefusal, useCodeRefusal, CodeRefusalAlert
- `code-host-words.ts`: ciRunName, shortCommit, ciRunProblemWords, CHECKS_WORDS, MERGEABLE_WORDS, pullRequestName, pullRequestProblemWords, checkedWords
- `copy-record-link.ts`: useCopyRecordLink
- `copy-text.ts`: CopyWords, useCopyText
- `current-link.tsx`: CurrentLink
- `desk.tsx`: Desk, PanelHeadingProps, Panel, PanelHeading, Feed
- `device-state-words.ts`: DEVICE_STATE_WORDS, DEVICE_STATE_TONES, placeInLineWords
- `duties.fixtures.ts`: aDuty
- `duty-unheld-note.tsx`: DutyUnheldNote
- `duty-words.fixtures.ts`: roleFor, CARETAKER, PLANNER, DEVOPS, DEVELOPER_LET_GO, dutyOf
- `duty-words.ts`: DUTY_LABELS, STAGE_DUTIES, dutyHolder, NOBODY, dutyDescription, fallbackWords, labelsFallingBackTo, holderOptions, dutiesHeldBy, holderName, holderNameOf, letGoHolderWords, passedOverWords, dutyLabels, suitsWords, dutyCountWords
- `engine-offers.ts`: ENGINES_DEFAULT_CHOICE, TypeOffer, typeOfferOf, modelChoices
- `engine-type-account-fields.tsx`: EngineTypeAccount, AccountChoice, EngineTypeChoice, OfficeDefaultChoice, officeDefaultLabel, EngineTypeAccountFields
- `engine-words.ts`: ENGINE_KIND_LABELS, ENGINE_KIND_ICONS, ENGINE_KINDS, EFFORT_LABELS, modelLabel, noLongerOfferedModelLabel, runEngineWords, standInForWords
- `environment-check-words.ts`: ENVIRONMENT_CHECK_STATE_WORDS
- `figures-sheet.tsx`: FiguresSheet
- `files-space-mention.tsx`: FilesSpaceMention
- `floating-menu.tsx`: FloatingMenu
- `folded-list.tsx`: FOLDED_LIST_SHOWN, foldedMoreWords, FoldedList
- `github-permissions-prompt.tsx`: permissionWords, GitHubPermissionsPrompt
- `google-mark.tsx`: GoogleMark
- `google-words.ts`: googleUnavailableWords
- `image-row.tsx`: IMAGE_LIMIT_IN_MB, ImageChanging, ImageRow, ImageRowEmpty
- `inline-title-edit.tsx`: InlineTitleEdit
- `item-card.tsx`: CardEdge, ItemCard, EmptyCard
- `mark-colours.ts`: markLabelColour
- `markdown-copy-blocks.tsx`: BlockProps, MarkdownNode, CopyableCodeBlock, codeOf, CopyableQuote, CopyBlockButton
- `markdown-copy.ts`: CopiedMarkdown, selectionAsMarkdown, markdownOf
- `markdown-text.fixtures.tsx`: rendered, documentOf
- `markdown-text.tsx`: RepositoryFilePlace, MarkdownText, AnswerText, MarkdownDocument
- `menu-placement.ts`: Box, Size, Placement, menuPlacement
- `more-sheet.tsx`: MoreSheet
- `motion-when-seen.ts`: useMotionWhenSeen
- `office-mark.tsx`: OfficeMark, OfficeLogo
- `on-screen-keyboard.ts`: KEYBOARD_ATTRIBUTE, useOnScreenKeyboard, useKeptInViewOnFocus, hideKeyboardOnPress
- `open-page-chip.tsx`: OpenPageChip
- `page-heading.tsx`: PageHeading, PageBack, usePageHeadingState, PageHeadingProvider, usePageHeading
- `page.fixtures.tsx`: Answer, Answers, Sent, stubService, openPage, closePage, choosePalette, heldAnswer, until, typed, buttonNamed, shownText
- `passkey-words.ts`: passkeysUnavailableWords, elsewhereWords, elsewhereHref, passkeyAtWords
- `person-avatar.tsx`: PersonAvatar
- `person-name.ts`: personName, roleName, roleFirstName
- `person-tag.tsx`: PersonTag, NamedTag
- `project-chip.tsx`: ProjectChip
- `project-image.ts`: IMAGE_PALETTES, otherPalette, versionsToTry, useShownProjectImage
- `project-mark.tsx`: ProjectMark
- `project-picker.tsx`: PROJECTS_SHOWN_AS_TILES, QUICK_PICKS, ProjectChoice, ProjectPicks, quickPicksFor, firstChoiceFor, useProjectPicks, ProjectPicker
- `project-words.ts`: publishingLabel, INSTALL_LABEL, COMMAND_KINDS, COMMAND_KIND_LABELS, STARTING_COMMANDS, INSTALL_INPUTS_LABEL, installInputsLine
- `rail-item.tsx`: RailItemFace, RailItemTooltip
- `rail-store.ts`: RAIL_EXPANDED_STORAGE_KEY, RAIL_SECTIONS_STORAGE_KEY, railSectionsStorageKey, RailStore, createRailStore, RailSectionsStore, createRailSectionsStore, RailExpansion, useRailExpansion, RailSectionsFold, useRailSectionsFold
- `rail.tsx`: Rail
- `record-mention.tsx`: OpenMentionedDecisionContext, RecordMention
- `refusal-alert.tsx`: RefusalAlert, refusalReasons
- `role-card-words.ts`: CapabilityInfo, CAPABILITIES, missingCapabilitiesWords, SESSION_DEFAULTS, HARD_SWITCH_LABELS, ENFORCEMENT_LABELS, ASKS_YOU_UNTIL_HIRED, RUN_LABELS, AUTHORITY_ROW_LABELS, AUTHORITY_VALUE_LABELS, AUTHORITY_VALUE_WORDS, cappedNote, CAP_REASONS, followedWords, PRESET_DEFAULT, presetDefaultWords, caretakerDefaultWords, CARETAKER_AUTHORITY_NOTE, authorityValueLabel, authoritySettingLabel, sameAuthorityValue, ownAndOthersOf, placesSettingOf, sameAuthoritySetting, settingOf, areaSetting, authoritySummaryLines, jobSettingsWords, authorityInEffect, authorityChoiceOf, authorityValueOf, authorityChoices, RoleTitles, roleTitlesOf, FieldValueNames, PLACES_ENGINE, ENGINES_DEFAULT, EACH_ENGINES_DEFAULT, effortText, takesEffort, engineSettingsLines, worksWithLines, ENGINE_CASCADE_LEVEL_WORDS, workCascadeLevelWords, modelAndEffortText, engineInCascadeText, workSourceText, taskLimitLabel, taskLimitShort, hardSwitchValueLabel, hardSwitchChoiceOf, hardSwitchValueOf, hardSwitchChoices, editLabel, webLabel, mcpToolKey, mcpToolSettingLines, permissionProfileLines, RoleCardFieldChange, fieldLabel, changeLine, proposedFieldChanges, roleChangeByLine, skillsChangeLine, fieldValueText
- `root-layout.tsx`: RootLayout
- `secret-value-input.tsx`: SecretValueInput
- `secret-value.ts`: SecretOnSave, secretOnSave, SECRET_ON_SAVE_WORDS
- `section-layout.tsx`: MenuSection, MenuGroup, SectionBack, SectionBackContext, SectionLayoutNarrow, SectionLayout, OpensFirstSection, SectionMenuItem
- `section-sheet.tsx`: SectionSheetControls, useSectionSheet, SectionPage, useSectionPage, SectionSheet
- `server-words.ts`: SERVER_STATE_BADGES, testedWords
- `shelf-tool-words.ts`: filesChangedWords, tokenCountWords, shelfToolAccessLabel, shelfToolLackWords, SITES_IN_A_SENTENCE, shelfToolAsksWords
- `shell.tsx`: Shell
- `show-more.tsx`: ShowMore
- `showing-page.ts`: useShowingPage
- `shown-image.ts`: ShownImage, useShownImage
- `side-panel-layout.ts`: SidePanelLayout, sidePanelLayout, useSidePanelLayout
- `side-panels.ts`: SHELL_PANELS_CLOSED, closePagePanels, usePagePanel, usePhoneChatPanel, useClosingShellPanels, ShellPanel, ShellPanelControls, useShellPanel
- `skill-chip.tsx`: SkillChip
- `skill-update-diff.tsx`: SkillUpdateDiff
- `skill-uses.ts`: skillUsesLabel
- `skill-words.ts`: pinnedVersionLabel, samePinnedVersion, sourceLabel
- `ssh-host-name.ts`: sshHostName
- `stand-in-engine-rows.tsx`: StandInEngineRow, StandInEngineChoice, withStandInMoved, StandInEngineRows, AddStandIn
- `status-strip.tsx`: StatusStrip
- `streamed-log-view.tsx`: LogFollowing, useLogFollowing, useFollowedEnd, StreamingTools, StreamedLogBody
- `strip-figure.tsx`: StripFigureAction, StripFigure, StripLabel
- `surfaces.ts`: Section, Surface, WORK_SECTIONS, WorkSectionKey, PEOPLE_SECTIONS, STATS_SECTIONS, SURFACES, SETTINGS, ACCOUNT_PATH, sectionsName, isOnSurface, sectionShown, sectionPageShown
- `tab-bar.tsx`: TabBar
- `test-instance-banner.tsx`: TestInstanceBanner
- `test-target-words.ts`: TEST_TARGET_KIND_LABELS, BUILT_TEST_TARGET_KINDS, ENTRY_POINT_KIND_LABELS, TEST_TARGET_FIELD_LABELS, entryPointWords, testTargetFieldsOf, testTargetFieldWords, commandsBeforeWords, memoryWords
- `text-diff.ts`: textDiff
- `theme-menu.tsx`: ThemeChoice, ThemeChoices, useThemeChoices, ThemeMenu
- `time.ts`: dayOf, dayInYearOf, weekdayOf, dayAndClockOf, clockOf, sameDay, dayLineWords, momentWords, durationWords, shortDurationWords, namedTimeWords, timeMarkWords
- `toasts.tsx`: Notice, Notices, ToastProvider, useToast, useNotices
- `token-count.tsx`: TokenCount, TokenFigure, TokenMeter, TokenInfo
- `token-words.ts`: NO_TOKENS, sumTokens, tokenKindLines
- `tone-badge.tsx`: ToneBadge
- `tone-words.ts`: Tone, ToneWords
- `tool-create-content.tsx`: ToolCreateContent
- `tool-create-words.ts`: requestWords, WORK_NAMES, requestOutcomeWords
- `tool-field-changes.tsx`: ToolFieldChanges, ToolTags
- `tool-mark-by-id.tsx`: ToolMarkById, toolThatStarted
- `tool-mark.tsx`: ToolMark
- `tool-material.tsx`: ToolMaterial
- `tool-work-change-content.tsx`: ToolWorkChangeContent
- `top-bar.tsx`: TopBar
- `try-again-words.ts`: tryAgainWords, useTryAgainWords
- `unified-diff-view.tsx`: UnifiedDiffView
- `unified-diff.ts`: DiffLineKind, DiffLine, diffLines
- `usage-figure.tsx`: UsageFigure, UsageMeter, EngineUsage
- `usage-window-words.ts`: pausedByUsageWindowWords, usageWindowUsedUpWords, engineSwitchedWords
- `use-clock.ts`: useClock
- `use-closed-from-outside.ts`: useClosedFromOutside
- `use-duty-holder.ts`: DutyHolder, useDutyHolder, dutyHolderOf, dutyUnheldWords
- `use-engine-name.ts`: useEngineName
- `use-hired.ts`: useHired
- `use-narrow-page.ts`: useNarrowPage
- `use-page-scroll-reset.ts`: usePageScrollReset
- `use-placed-list.ts`: usePlacedList
- `use-sign-out.ts`: SignOutOf, useSignOut
- `use-streamed-log.ts`: StreamedLog, LogRead, LogSource, useStreamedLog
- `use-tab-visible.ts`: useTabVisible
- `use-tool-on-shelf.ts`: useToolOnShelf
- `use-user-name.ts`: You, UserNamer, isSignedInUser, userName, useSignedInUserId, useUserName
- `user-activity.ts`: pageAt, reportedTimeZone, useReportingActivity
- `user-menu.tsx`: UserMenuItem, useUserMenuItems, UserMenu
- `user.fixtures.ts`: SIGNED_IN, BY_YOU, BY_ANN, signIn
- `window-part.tsx`: WindowPart, ChoiceWords, SwitchChoice, PathsField
- `workflow-inputs.tsx`: CHOOSE_OPTION, WorkflowInputControl, workflowInputValuesOf
- Tests: ask-devops.test.tsx, code-host-words.full.test.ts, duty-unheld-note.test.tsx, duty-words.full.test.ts, engine-words.full.test.ts, figures-sheet.full.test.tsx, floating-menu.full.test.tsx, folded-list.test.tsx, mark-colours.full.test.ts, markdown-copy.test.ts, markdown-text.full.test.tsx, markdown-text.test.tsx, menu-placement.full.test.ts, more-sheet.test.tsx, motion-when-seen.test.tsx, office-mark.test.tsx, on-screen-keyboard.test.tsx, person-avatar.full.test.tsx, project-mark.full.test.tsx, project-picker.test.tsx, rail-store.full.test.ts, rail.test.tsx, role-card-words.full.test.ts, secret-value.test.ts, section-layout.test.tsx, side-panel-layout.test.ts, side-panels.test.tsx, skill-uses.full.test.ts, stand-in-engine-rows.test.tsx, status-strip.full.test.tsx, tab-bar.test.tsx, text-diff.test.ts, time.full.test.ts, token-words.full.test.ts, try-again-words.full.test.ts, unified-diff.full.test.ts, usage-window-words.test.ts, use-page-scroll-reset.test.tsx, user-activity.full.test.ts, user-menu.test.tsx

### shell/activity/

- `activity-feed.tsx`: ActivityFeed
- `activity-figure.tsx`: ActivityFigure, activityFigureName
- `activity-grouping-store.ts`: ACTIVITY_GROUPINGS, ActivityGrouping, ACTIVITY_GROUPING_STORAGE_KEY, ActivityGroupingStore, createActivityGroupingStore, useActivityGrouping
- `activity-panel-width.ts`: ACTIVITY_PANEL_WIDTH_STORAGE_KEY, ACTIVITY_PANEL_WIDTHS, showActivityPanelWidth, rememberActivityPanelWidth, useActivityPanelLayout
- `activity-panel.tsx`: ActivityPanel
- `activity-sessions-words.ts`: SessionStateWords, sessionStateWords, sessionKindWords, sessionTimeWords, sessionQuestionWords
- `activity-sessions.ts`: PersonActivity, PersonSessions, THE_OFFICE_KEY, personKey, byPerson, bySubject
- `activity-words.ts`: ActivityGroup, ACTIVITY_GROUPS, GroupedActivity, groupedActivity, StateWords, stateWords, kindWords, inStateWords, spanWords, detailWords, ActivityPlace, placeOfSubject, activityPlaceOf, activityCountWords, NOTHING_RUNNING, NOTHING_RUNNING_HERE, WHAT_SHOWS_HERE
- `activity.fixtures.ts`: TASK_ID, INITIATIVE_ID, NOW, subjectActivity, runningExperiment, environmentCheckItem, ciRunItem, testInstanceItem, actionRunItem, backgroundRunItem, connectedDeviceItem, failedTaskItem, OFF_BOARD_TASK_ID, offBoardTaskItem, minutesAgo, sessionOf
- `use-activity-panel.ts`: ActivityPanelControls, useActivityPanel
- Tests: activity-feed.test.tsx, activity-figure.test.tsx, activity-grouping-store.test.ts, activity-sessions-words.test.ts, activity-sessions.test.ts, activity-words.full.test.ts

### shell/attachments/

- `add-attachment-menu.tsx`: UPLOAD_FILES, FROM_A_FILES_SPACE, AddAttachmentMenu
- `attachment-chips.tsx`: AttachmentChips, DocumentDialog
- `attachment-download-link.tsx`: AttachmentDownloadLink
- `attachment-gallery.tsx`: AttachmentGallery
- `attachment-picker.tsx`: AttachmentPicker
- `attachment-rounds.ts`: AttachmentRound, attachmentRounds, attachmentsOfGateRun, oneRound, roundName
- `attachment-selection.ts`: AttachmentSelection, NOTHING_PICKED, AttachmentPicking, pressAttachment, pickedAmong, pickedMark, pressAll, AttachmentChoice
- `attachment-viewer.tsx`: MessageImageShown, ViewedImage, IMAGE_REMOVED, AttachmentViewer
- `document-window.tsx`: DocumentShownAs, shownAsOf, DocumentText, DocumentWindow
- `files-space-link-attachment-words.ts`: linkMarkWords, filesSpaceLinkIcon, copiedFromWords, staysInFilesSpaceWords, removeAttachmentsWords, SAVE_TO_FILES_SPACE
- `files-space-link-chip.tsx`: FilesSpaceLinkAttachment, FilesSpaceLinkChipContent, FilesSpaceLinkMark
- `files-space-link-window.tsx`: LinkWindowKind, linkWindowKindOf, LinkedFile, FilesSpaceLinkWindow, HtmlLinkWindow, LinkedFileDownload
- `html-preview-dialog.tsx`: HtmlPreviewDialog, OpenTheOriginal, HtmlPreviewWindow
- `image-thumbnail.tsx`: ImageThumbnail
- `pasted-files.fixtures.ts`: clipboardOf, paste, screenshot
- `pasted-files.ts`: pastedFiles, pastedImageName, usePastedFiles
- `pending-attachment.ts`: PendingAttachment, attach, pendingPicks, attachAll, pendingName
- `pending-attachments-field.tsx`: PendingAttachmentsField
- `pictures-and-recordings.ts`: isPictureOrRecording, recordingLength
- `plain-text-file.tsx`: PlainTextFile
- `recording-thumbnail.tsx`: RecordingThumbnail
- `remove-attachment-step.tsx`: AttachmentRemoval, RemovableAttachment, AddedByTip, RemoveParts, NO_REMOVAL, WithRemoveStep
- `thumbnail-button.tsx`: ThumbnailButton
- `use-attachment-authors.ts`: AttachmentAuthors, useAttachmentAuthors
- `use-attachment-content-url.ts`: useAttachmentContentUrl
- `use-pending-files-space-picks.ts`: PendingFilesSpacePicks, usePendingFilesSpacePicks
- `use-remove-attachments.ts`: removedToast, useRemoveAttachments
- `window-steps.tsx`: SavableAttachment, WindowParts, NO_WINDOW_STEPS, WithWindowSteps
- Tests: attachment-chips-removal.test.tsx, attachment-chips.test.tsx, attachment-gallery.full.test.tsx, attachment-rounds.full.test.ts, attachment-selection.test.ts, attachment-viewer.full.test.tsx, files-space-link-attachment-words.full.test.ts, files-space-link-chips.test.tsx, pasted-files.full.test.ts, pictures-and-recordings.test.ts, replaced-attachment.test.tsx

### shell/branch-picker/

- `branch-picker-words.ts`: BranchChoice, BranchChoices, taskBranchOf, taskOfBranch, branchChoicesOf, InitiativeChoice, initiativeChoicesOf, TaskChoice, taskChoicesOf, taskChoicesOn, choiceValueOf, BRANCH_PICKER_GROUPS, FETCHING_BRANCHES, NO_BRANCH_MATCHES, TASK_BRANCH_NOTE, fetchProblemWords
- `branch-picker.tsx`: BranchPicker, BranchChoice
- Tests: branch-picker.test.tsx

### shell/chat/

- `ask-in-chat.tsx`: AskInChat, ChatThreadToOpen, useOpenWithDraft, useAskInChat, AskInChatButton
- `chat-button.tsx`: focusChatOpener, useChatToggle, ChatButton, ChatMark
- `chat-drawer-width.ts`: CHAT_DRAWER_WIDTH_STORAGE_KEY, CHAT_DRAWER_WIDTHS, OVER_QUERY, ChatDrawerPlace, ChatDrawerLayout, showChatDrawerWidth, rememberChatDrawerWidth, chatDrawerLayout, useChatDrawerLayout
- `chat-drawer.tsx`: ChatDrawer
- `chat-standing.tsx`: StandingWords, StandingDot
- `chat-store.ts`: ChatTab, ChatPlace, ChatLanding, CHAT_STORAGE_KEY, ChatStore, tabStorage, createChatStore
- `chat-tabs.tsx`: ChatTabs
- `chat-words.ts`: PersonActivity, ChatPerson, ChatStanding, chatStanding, ChatButtonLook, chatButtonLook, chatButtonWords, withoutThreadShown
- `delete-threads-dialog.tsx`: DoomedThread, DeleteThreadsDialog
- `deletion-words.ts`: DeletionLockWords, deletionLockWords, deleteTitle, deletedToast
- `open-page.ts`: MatchedRoute, openPageOf, useOpenPage
- `started-by-tool-note.tsx`: StartedByToolNote
- `thread-more-sheet.tsx`: ThreadMoreSheet
- `thread-selection.ts`: ThreadSelection, NOTHING_PICKED, pickable, pickedAmong, pressRow, pickedMark, pressAll
- `use-chat-people.ts`: useChatPeople, useThreadShown
- `use-chat.tsx`: ChatControls, ChatProvider, useChat, useChatLandingProposal, useChatLandingDecision
- Tests: chat-back.test.tsx, chat-drawer-width.full.test.ts, chat-store.full.test.ts, chat-tabs.full.test.tsx, chat-words.full.test.ts, delete-threads-dialog.test.tsx, open-page.full.test.ts, thread-more-sheet.test.tsx, thread-selection.test.ts, tool-thread.test.tsx

### shell/commands/

- `command-notes.tsx`: CommandNote, CommandHelp, SkillCommandClash
- `command-picker.tsx`: Commands, useCommands
- `command-words.ts`: CommandChoice, COMMAND_KIND_WORDS, commandQueryOf, commandChoices, matchingCommands, officeCommandClashWords
- Tests: commands.full.test.tsx

### shell/conversation/

- `allow-changes.tsx`: AllowChangesBar
- `approval-card.tsx`: ApprovalCard
- `bug-task-card.tsx`: BUG_TASK_GOES, proposesWords, BugTaskCard, BugTaskWindowOf, BugTaskAnswered
- `cache-mark.tsx`: useCacheState, CacheMark
- `changed-fields.tsx`: ChangedFields
- `composer-images.fixtures.tsx`: THREAD_ID, aThread, stubObjectUrls, aFile, ShownComposer, showComposer, drop, dragOver
- `composer.tsx`: PrefilledNote, Composer
- `context-bar.tsx`: ContextBar
- `context-reading-words.ts`: ReadingShown, ReadingPart, ReadingLimitMark, ReadingMeter, ContextReadingLook, threadReadingLook, endedRunReadingLook
- `context-reading.tsx`: SessionRow, ContextReading
- `context-words.ts`: MOVE_WORDS, ContextChoice, CONTEXT_CHOICES, overrideOf, contextChoiceOf, CacheState, cacheStateAt, startsASessionWords, offersAChoice, contextChoiceWords, tokensShort, contextDetail, contextLabel, newSessionLabel, earlierSessionLabel, contextBarLabel, stageContextLimitWords, stageSessionRestartedWords
- `decision-answered.tsx`: DecisionAnswered
- `decision-card.fixtures.tsx`: INITIATIVE_ID, PLANNING_THREAD, TASK_THREAD, CHAT_THREAD, CONSULTATION_ON_TASK, DECISION_ID, TASK, PLANNER, REVIEWER, FORMAT, FILE_NAME, COLUMNS, STORES, aDecision, rendered, buttonsNamed, buttonName, buttonNamed, fieldsLabelled, fieldLabelled, type, click, radio, checkbox, settle
- `decision-card.tsx`: DecisionCardPlace, DecisionCardProps, DecisionCard, DecisionInThread, DecisionCardLinkContext
- `decision-compact.tsx`: CompactDecision
- `decision-drafts.tsx`: DecisionDraftsProvider, DecisionDraftHandle, useDecisionDraft, useTakeOver
- `decision-form-words.ts`: QuestionDraft, DecisionDraft, COMPACT_QUESTIONS, FEED_COMPACT_QUESTIONS, decisionSummary, initialDraft, isAnswered, inWords, missingAnswer, submitBlockedWords, answeredCount, progressWords, allChoices, isCompact, canBeDismissed, draftChanges, draftKeptWords, moreQuestionsWords, draftAnswerWords, severalPicks, submittedAnswer, acceptAnswer, askedAgainAnswer, dismissedAnswer, AnsweredLine, answeredLines, formAnswerWords, EMPTY_QUESTION_DRAFT
- `decision-form.tsx`: DecisionFormProps, DecisionForm, Dismissal, useDismissal, DismissButton, DismissStep, ProgressLine
- `decision-on-task.tsx`: DecisionOnTask
- `decision-parts.tsx`: DecisionAnsweringProps, useDecisionThread, useNamedAttachments, bringDecisionCardIntoView, decisionCardElementId, DecisionFrame, DecisionHeading, DecisionWindowTitle, DecisionDetail, ContextFirstLine, ConsultationNote, TAKE_IT_OVER_FIRST, FollowUpsHint, AnswerRefused, AnsweringHints, stillAnsweringHint, ClosedLine, LinkToConsultation, useConsultationId, consultantName, askerName, useAnswering
- `decision-window.tsx`: DecisionWindow, MentionedDecisionWindow
- `decision-words.ts`: atUsersRequestWords, CLOSED_WORDS, closedWords, namedAttachments, decisionDetailsWords
- `details-store.ts`: DETAILS_STORAGE_KEY, DetailsStore, createDetailsStore, Details, useDetails
- `details-switch.tsx`: DetailsSwitch
- `devops-proposal-changes.tsx`: ProposedCommandChanges, commandWords, ProposedTestTargetChanges, ProposedActionChanges, ProposedStageChanges, ProposedStageFieldChanges, ProposedProjectPipelineFields, ProposedSkillInstallFields, ProposedSkillUpdateFields
- `edit-in-library.ts`: useEditInLibrary
- `handover-notes.tsx`: HandoverNote, HandoverNotes, HandoverNotesProvider, useHandoverNotes
- `held-call-card.tsx`: HeldCallCard
- `held-call-input.ts`: InputValue, InputEntry, inputLabel, inputEntries
- `idea-card.tsx`: IdeaCard
- `link-card-words.ts`: personStatus
- `link-card.tsx`: LinkCard
- `message-field.tsx`: MessageField
- `message-groups.ts`: TurnMessage, ToolCall, MessageGroup, LogLine, LogPiece, withLogLines, withDayLines, groupedMessages
- `message-images.ts`: PendingMessageImage, UploadMessageImages, MessageImages, useMessageImages, messageImageProblems
- `message-list.tsx`: LINKED_CARD_SELECTOR, SendAgain, HandoverNoteReader, ToolsAnswer, MessageList
- `message-visibility.ts`: visibleMessages, onlyDetailsWouldShow, latestToolCall
- `office-action-proposal.tsx`: OfficeActionChange, SubjectLink, OfficeActionBody
- `office-setup-changes.tsx`: ProposedOfficeSetupChange, officeSetupApplyLabel, ProposedOfficeSetup
- `office-status-card.tsx`: OfficeStatusCard
- `office-status-words.ts`: waitingWords, pausedWords
- `pending-message-images.tsx`: PendingMessageImages
- `proposal-card.tsx`: ProposalCard
- `proposal-on-flow.tsx`: ShowOnFlowButton, showsOnFlow, useProposalShown, OfficeProposalOnFlow, ProjectProposalOnFlow
- `proposal-search.ts`: ProposalSearch, proposalSearchOf
- `proposed-route-changes.tsx`: ProposedRouteChanges, RoutesOutChange, ProposedFlow
- `proposed-routes.fixtures.ts`: FULL_NOW, FULL_PROPOSED, FULL_ROUTES, ROUTES_PROPOSAL_ID, ROUTES_PROPOSAL, PROJECT_ROUTES_PROPOSAL_ID, PROJECT_ROUTES_PROPOSAL
- `shelf-tool-version-card.tsx`: ShelfToolVersionCard
- `stop-button.tsx`: mayStopThread, Stopping, useStopping, StopButton
- `stopped-messages.ts`: UserMessage, stoppedMessages
- `thread-composer.tsx`: ThreadComposer, ReadOnlyNote
- `thread-drafts.tsx`: MessageDraft, draftMentioning, ThreadDrafts, ThreadDraftsProvider, useThreadDrafts
- `thread-link.tsx`: ThreadLink
- `thread-sessions.ts`: ContextLineMessage, ThreadSession, SessionPieces, threadSessions, piecesBySession
- `thread-title.ts`: threadTitle
- `thread-view.tsx`: PhoneMore, ThreadView, ThreadLog, ThreadLoader, ThreadTitle
- `thread-writing.ts`: takesMessages, writingPlaceholder
- `use-answering.ts`: ProposalAnswering, useAnswering
- Tests: allow-changes.test.tsx, bug-task-card.test.tsx, composer-images.full.test.tsx, composer-images.test.tsx, composer-mention.test.tsx, context-reading-words.full.test.ts, context-reading.full.test.tsx, context-words.full.test.ts, decision-card.full.test.tsx, decision-drafts.full.test.tsx, decision-form-words.full.test.ts, decision-on-task.full.test.tsx, decision-words.full.test.ts, details-store.full.test.ts, devops-proposal-changes.full.test.tsx, experiment-subject-link.test.tsx, held-call-input.test.ts, link-card-words.full.test.ts, message-field.full.test.tsx, message-groups.full.test.ts, message-list-images.full.test.tsx, message-list-kinds.full.test.tsx, message-list.full.test.tsx, message-visibility.full.test.ts, office-status-words.full.test.ts, proposal-card.full.test.tsx, proposal-on-flow.full.test.tsx, stop-button.test.tsx, stopped-messages.test.ts, thread-drafts.test.tsx, thread-sessions.full.test.ts, thread-title.full.test.ts, thread-writing.full.test.ts

### shell/devices/

- `device-parts.tsx`: registerBrowserDeviceTransports, usbKindChoice, DevicesNote
- `device-relays.ts`: keepDeviceRelay, keepsDeviceRelay, deviceNotice, subscribeToDeviceNotices, closeEveryDeviceRelay
- `device-words.ts`: DEVICE_KIND_WORDS, NOT_USED_YET, PAIR_WIRELESS_HINTS, PAIR_WIRELESS_ERRORS, KEEP_TAB_OPEN
- `emulator-workstation.fixtures.ts`: READY_WORKSTATION
- `project-device-over-usb.ts`: notReachedWords, openProjectDeviceOverUsb, isTheDevice
- `project-device-words.ts`: PROJECT_DEVICE_STATE_WORDS, PROJECT_DEVICE_STATE_TONES, isOverUsb, holderName, projectDeviceChoiceWords, notAProjectDeviceWords, LAST_USE_ENDED_WORDS
- `run-relays.ts`: RunRelay, RunRelayStart, needsBrowserWords, keepTabOpenWords, useRunRelayStart, useRunRelays
- `wireless-pairing-fields.tsx`: WirelessPairingFields, WirelessPairingErrors, NO_WIRELESS_PAIRING_FIELDS, wirelessPairingOf, phonePortOf, WirelessPairingDraft, useWirelessPairingDraft, WirelessPairingInputs
- Tests: wireless-pairing-fields.test.ts

### shell/devices/android-usb/

- `adb-packets.ts`: ADB_HEADER_LENGTH, ADB_MAX_PAYLOAD, ADB_COMMANDS, ADB_AUTH_TYPES, AdbHeader, AdbPacket, adbHeaderOf, AdbPacketReader, needsZeroLengthTransfer, AdbAuthorisation, adbPacketBytes
- `android-usb-words.ts`: NEEDS_WEBUSB, NEEDS_SECURE_CONTEXT, USB_DEBUGGING_HINT, ALLOW_USB_DEBUGGING, ADB_SERIAL, ANDROID_PHONE, PHONE_IN_USE, NO_SERIAL_NUMBER, NO_USB_DEBUGGING, BrowserSystem, browserSystemOf, accessDeniedWords, hex4
- `webusb-adb.ts`: AndroidUsbOptions, androidUsbTransport
- Tests: adb-packets.test.ts, webusb-adb.test.ts

### shell/drawn-parts/

- `drawn-block.tsx`: isDrawnBlock, DrawnBlock
- `drawn-part-view.tsx`: DrawnPartView
- Tests: drawn-block.test.tsx

### shell/files-space-picker/

- `files-space-picker-use.ts`: FilesSpacePickerWork, READING_WORK, FilesSpacePickerWorkOrReading, PickedEntry, PickedFolder, PickedFolderAt, AttachedAs, FilesSpacePickerAttach, FilesSpacePickerSave, FilesSpacePickerChoose, FilesSpacePickerSetProjectSpace, PickedToolsFolder, FilesSpacePickerSetToolsFolder, FilesSpacePickerUse, addressesOf
- `files-space-picker-words.ts`: ATTACH_TITLE, SAVE_TITLE, PLACES, FOR_THIS_WORK_GROUP, FILES_SPACES_GROUP, PROJECT_SPACES_GROUP, FOLDER_CRUMB, FIND_BY_NAME, NEW_FOLDER, NAME_FIELD, MAKE_FOLDER, SHOW_MORE, EMPTY_FOLDER, NO_FILES_SPACE, OPEN_SETTINGS, TRY_AGAIN, TRYING_AGAIN, FILES_SPACES_UNREADABLE, listingLabel, unreachableWords, beingCopiedWords, readingFolder, cantBeRead, unreachableTitle, newFolderIn, nameAlreadyInFolder, NAME_NEEDED, pickerFolderPathWords, matchesLabel, findingWords, noMatchWords, FIND_UNREADABLE, attachLinksLabel, ATTACH_COPIES, PICK_FIRST, FOLDER_IS_A_LINK, overAttachLimit, pickLabel, leaveOutLabel, PICKED_STRIP, pickedWords, linksAttachedToast, copiesAttachedToast, NOT_ATTACHED, SAVE_HERE, savedToast, OPEN, NOT_SAVED, SET_PROJECT_SPACE_TITLE, PROJECT_SPACE_FORM, A_NEW_FOLDER, THE_FOLDER_BELOW, SET_AS_PROJECT_SPACE, MAKE_THE_FOLDER_AND_SET_IT, NOT_SET, newFolderNamedWords, overlapsWords, alreadyHoldsWords, CHOOSE_TOOLS_FOLDER_TITLE, USE_AS_TOOLS_FOLDER, TOOLS_FOLDER_NOT_CHANGED
- `files-space-picker.tsx`: FilesSpacePickerProps, FilesSpacePicker, useFilesSpacePickerStep, addressesOf, READING_WORK, AttachedAs, FilesSpacePickerAttach, FilesSpacePickerChoose, FilesSpacePickerSave, FilesSpacePickerSetProjectSpace, FilesSpacePickerSetToolsFolder, FilesSpacePickerUse, FilesSpacePickerWork, FilesSpacePickerWorkOrReading, PickedEntry, PickedFolder, PickedFolderAt, PickedToolsFolder
- `folder-rows.tsx`: RowPicking, FolderRowsProps, FolderRows
- `picker-start.ts`: ProjectSpacePlace, PickerPlace, lastFolderStorageKey, rememberLastFolder, forgetLastFolder, lastFolder, byName, everyProjectSpace, workSpaces, PickerStart, startOf, rootOfFirst
- `places-list.tsx`: PlacesList
- `project-space-choice.ts`: ProjectSpaceAs, pathsOverlap, projectSpaceRefusal, overlapRefusal, projectSpaceChoiceOf
- `use-picker-view.tsx`: FIND_BY_NAME_PAUSE_MS, PickerView, usePickerView
- Tests: files-space-picker.test.tsx

### shell/files-spaces/

- `files-space-link-words.ts`: filesSpaceWhereWords, folderPathOf, filesSpaceLinkStateWords, filesSpaceLinkName, filesSpaceLinkKind, filesSpaceLinkTooltip, filesSpaceLinkItemCount, TRY_AGAIN
- `files-space-progress-context.ts`: UploadTarget, FileToUpload, TrackedTransfer, TransferToTrack, Clash, ClashAnswer, FilesSpaceProgress, FilesSpaceProgressContext, useFilesSpaceProgress, onClashOf
- `files-space-progress-panel.tsx`: FilesSpaceProgressPanel
- `files-space-progress-provider.tsx`: FilesSpaceProgressProvider, ClashWindow, ClashOptions
- `files-space-words.ts`: sizeWords, STORAGE_KIND_ICONS, EntryKindShown, ENTRY_KIND_ICONS, entryKindShown, itemCountWords, entrySizeWords, modifiedWords, ClashWrite, ClashChoice, clashTitle, KEEP_BOTH, REPLACE, SKIP, CONTINUE, CLOSE, CLASH_CHOICES, keepBothWords, REPLACE_WORDS, skipWords, forTheRestWords, keepBothName, PROGRESS_PANEL, FOLD, UNFOLD, WAITING, CONNECTION_LOST, UPLOADED, MOVED, COPIED, SKIPPED, TRY_AGAIN, ProgressKind, progressHead, progressHeadOfFolders, progressStrip, percentWords, toFolderWords, bytesOfWords, cancelLabel, tryAgainLabel, notUploaded, overSizeLimit, breaksNameRule, filesSpaceFull, answerLost, progressSheetTitle, CHANGE_ICONS, CHANGE_VERBS
- `upload-queue.ts`: UploadApi, UnfinishedUpload, UnfinishedUploads, UploadQueueOptions, ProgressRowState, ProgressRow, ProgressSummary, isActive, canTryAgain, canCancel, progressSummary, refusalBeforeSending, unfinishedUploadKey, storedUnfinishedUploads, isConnectionLost, UploadQueue
- Tests: files-space-link-words.full.test.ts, files-space-progress-provider.test.tsx, upload-queue.test.ts

### shell/fire-alarm/

- `alarm-button.tsx`: AlarmButton
- `alarm-note.tsx`: AlarmNote
- `fire-alarm-review.tsx`: FireAlarmReview, FireAlarmReviewProvider, useFireAlarmReview
- `fire-alarm-words.ts`: AllClearChoice, ALL_CLEAR_CHOICES, ResumePill, ResumeWords, resumeWords, allClearSummary, FireAlarmWayWords, FIRE_ALARM_WAYS, stricterWays, alarmHoldsChats, soundedWords, soundRefusedWords, alarmStateWords, alarmFigureWords, GOING_ON_BADGES, PAUSED_BY_THE_ALARM
- Tests: alarm-button.test.tsx

### shell/installed-apps/

- `installed-app-parts.tsx`: InstalledAppMarkBadge, FullAccessBadge, ReachedWithFullAccess, InstalledAppHealthMark, InstalledAppHealthNow
- `installed-app-words.ts`: MARK_WORDS, HEALTH_WORDS, appOfProjectWords, readingWords
- `use-apps-on-server.ts`: useAppsOnServer, useHasFullAccess

### shell/issues/

- `import-issues-dialog.tsx`: ImportIssuesDialog, IssuesRefused
- `issue-words.ts`: MOST_PICKED, MOST_LISTED, PICKED_ENOUGH, SIGN_IN_TO_IMPORT, issueImportOf, issuesMatching, openedWords, repositoryOfIssue, issuesPageOf, notImportedWords, importWords, importedWords, IssuesRefusal, issuesRefusalOf
- Tests: issue-words.test.ts

### shell/mentions/

- `mention-field.tsx`: MentionField
- `mention-picker.tsx`: Mentions, MentionsOptions, useMentions, useWorkProjectIds
- `mention-words.ts`: MENTION_KINDS, MentionKind, Mentionable, PickedMention, MENTION_PICKER_NAME, FILES_GROUP, FileMentionable, OPEN_PAGE_MENTION, offersOpenPage, mentionsOpenPage, MentionQuery, MENTIONS_SHOWN, mentionQueryAt, mentionables, matchingMentionables, FILES_SHOWN, fileMentionables, withMentionLinks
- Tests: mention-words.full.test.ts

### shell/notifications/

- `desktop-channel.ts`: DesktopPermission, desktopPermission, askForDesktopPermission, DesktopChannel
- `in-app-channel.tsx`: useInAppChannel
- `needs-you-feed.tsx`: NeedsYouFeed
- `needs-you-panel-width.ts`: NEEDS_YOU_PANEL_WIDTH_STORAGE_KEY, NEEDS_YOU_PANEL_WIDTHS, showNeedsYouPanelWidth, rememberNeedsYouPanelWidth, useNeedsYouPanelLayout
- `needs-you-panel.tsx`: NeedsYouPanel
- `needs-you-tab.ts`: useNeedsYouTab
- `notification-channel.ts`: NotificationPerson, NotificationTool, NotificationLink, ShownNotification, NotificationChannel
- `notification-channels.ts`: useNotificationChannels, NotificationChannels
- `notification-words.ts`: OFFICE_TITLE, NotificationTarget, targetOf, toolMessageTarget, linkOf, serviceDown, tabTitle, blinkingTabTitle, personOf, aboutLine, notificationLineOf
- `now-words.ts`: OUTCOME_NAMES, OUTCOME_TONES, OUTCOME_EDGES, needsYouWords, waitingForYouWords, desksWords, sinceWords, inStageWords, resetWords, resetMomentWords, UsageWindows, UsageWindow, NamedUsageWindows, namedUsageWindows, desksInUseShown, fiveHourWindowName, percentWords, UsageTone, usageTone, meterFilled, UsageReading, UsageColumn, UsageFigureWords, usageFigureWords, fullestFiveHour, usageFigureLabel
- `off-board-failed-card.tsx`: OFF_BOARD_TASK_FAILED, RETRY, OPEN_THE_DECISION, failedLineWords, retryHintWords, agoWords, retryAnswer, OffBoardFailedCard, isOffBoardFailure
- `office-messages-slot.tsx`: useOfficeMessages, OfficeMessages, OfficeMessageList
- `office-messages.ts`: OfficeMessage, OfficeMessageSources, OfficeMessageList, officeMessages, OfficeMessageTone, OfficeMessageWords, officeMessageWords, officeMessageKey
- `stand-in-choice-card.tsx`: StandInChoiceCard, StandInChoiceOnTask, useShownChoices
- `stand-in-choice-words.ts`: STAND_IN_CHOICE_TITLE, SWITCH_NOW, SWITCH_ALL_NOW, standInContextLine, contextSizeWords, ranOutWords, NO_ROOM, standInWords, waitsForResetWords, leftWithoutGoingOn, choiceName, whySwitchDisabled, whySwitchAllDisabled, shownChoices, ChoiceNarrowing
- `tool-message-opener.tsx`: MessageToOpen, ToolMessageOpenerProvider, useOpenToolMessage
- `tool-message-words.ts`: toolSpeakerWords, siteOpenedBy
- `tool-request-card.tsx`: ToolRequestCard
- `tool-thread-decision-card.tsx`: ToolThreadDecisionCard
- `tool-version-card.tsx`: ToolVersionCard
- `tool-version-words.ts`: toolVersionWaitsWords, whyToolVersionWaits
- `use-mute-tool.ts`: useMuteTool
- `use-needs-you-panel.ts`: NeedsYouPanelControls, useNeedsYouPanel
- `use-needs-you.ts`: useNeedsYou
- `use-usage-windows.ts`: useUsageWindows
- `use-waiting-for-you.ts`: useWaitingForYou
- `waiting-for-you-feed.tsx`: WaitingForYouGroup, WaitingForYouFeed
- `waiting-for-you-words.ts`: WAITING_FOR_YOU_KIND_NAMES, WAITING_FOR_YOU_KIND_TONES, EVERYTHING_IT_WAITED_FOR_IS_DONE, pullRequestTroubleWords, skillUpdatesWords, officeUpdateWords
- Tests: needs-you-feed.full.test.tsx, needs-you-tab.full.test.tsx, notification-channels.full.test.tsx, notification-words.full.test.ts, now-words.full.test.ts, office-messages.test.ts, stand-in-choice-card.full.test.tsx, stand-in-choice-words.full.test.ts, tool-message.test.tsx, tool-version-words.test.ts, waiting-for-you-feed.full.test.tsx

### shell/page-bridge/

- `app-state.ts`: readAppState
- `click.ts`: click
- `collectors.ts`: collectPageResult
- `console-buffer.ts`: CONSOLE_MESSAGE_CHARACTERS, stringifiedValue, ConsoleBuffer, consoleBuffer, installConsoleBuffer
- `go-to-route.ts`: isAppPath, goToRoute
- `network-log.ts`: NetworkLog, networkLog, observeNetwork
- `page-performance.ts`: PagePerformance, PerformanceSample, summarisedPerformance, samplePagePerformance
- `paging.ts`: ListParams, NewestFirstPage, newestFirstPage
- `press-keys.ts`: ParsedKeys, parseKeys, pressKeys
- `read-page.ts`: roleOf, nameOf, describedElement, outlineOf, readPage
- `redaction.ts`: QUERY_VALUE_CHARACTERS, URL_CHARACTERS, capped, redactedUrl, redactedRoute, isPrivate, isSecretField, PRIVATE_MARK, safeJson
- `run-script.ts`: runScript
- `scroll.ts`: scroll
- `serialise.ts`: safeJson
- `share-tab.tsx`: ShareThisTabButton
- `target.ts`: ElementSummary, summaryOf, resolveTarget
- `type-text.ts`: typeText
- `use-shared-tab.ts`: useThisTabsShareId, useThisTabsConnectionState, useThisTabsShare, useTabIsSharedWith, useSharedTabConnection
- Tests: app-state.test.ts, console-buffer.test.ts, operators.test.tsx, page-performance.test.ts, redaction.test.ts, run-script.test.ts, serialise.test.ts, share-tab.test.tsx, use-shared-tab.test.tsx

### shell/pipelines/

- `apply-template-edit-dialog.tsx`: TemplateEdit, ApplyTemplateEditDialog
- `library-commands.ts`: useLibraryCommands, projectCommandsOf
- `pipeline-choices.ts`: PipelineChoice, PipelineChoiceGroup, ChoosingProject, taskPipelineChoices, openingChoice, defaultPipelineChoices, choiceById, brokenWords
- `pipeline-picker.tsx`: PipelinePicker
- `pipeline-search.ts`: PipelineSearch, pipelineSearchOf
- `pipeline-use-words.ts`: pipelineUseLine, projectPipelineUseLine
- `pipeline-words.ts`: PUBLISH_TARGET_NAMES, PUBLISH_RESULT_NAMES, PUBLISH_TARGET_WORDS, StageFieldChange, stageFieldChanges, stagesLine, copiedFromWords, whoWorks, counted, thousands, StageChange, stageChanges
- `publishing-a-branch.fixtures.ts`: PIPELINE_FOR_PUBLISHING_A_BRANCH
- `remove-pipeline-dialog.tsx`: RemovePipelineDialog
- `stage-check-alerts.tsx`: StageCheckAlerts
- `stage-commands.ts`: ANOTHER_KEY, StageCommandSource, StageCommandChoice, commandChoices, commandWords, namedCommands, commandKeysOf
- `stage-context-limit-fields.tsx`: StageContextLimitFields
- `stage-edits.ts`: StageKind, AgentStage, ScriptStage, PublishStage, StageCommand, STAGE_KIND_NAMES, STAGE_KIND_ICONS, addStage, addStageFrom, stageFromTemplate, AddedStage, namedAmong, standaloneStage, removeStage, replaceStage, StageWorker, stageWorker, withRole, withDuty, withCommand, canContinue
- `stage-form.tsx`: StageFormProps, StageForm
- `stage-permission-fields.tsx`: StagePermissionFields
- `stage-permissions.ts`: narrowerRuns, narrowerSettings, withPermissions, withMcpToolSetting, withCommands
- `stages-check.ts`: StagesCheckState, checkAwaited, StageProblemsByLevel, byLevel
- `template-link.ts`: WHO_FIELD, TemplateFields, templateFields, fieldsDiffering, fieldsChanged, withTemplateFields, unlinkedStage, templateFieldLabel, templateFieldWords, differenceWords, replacedWords, stageCount, linkedPipelineWords
- `use-pipelines.ts`: useEveryPipeline, useEveryPipelineRead, useProjectPipelineChoices, asPipeline
- `use-save-as-template.ts`: useSaveAsTemplate, shownName
- Tests: pipeline-choices.test.ts, pipeline-use-words.full.test.ts, pipeline-words.full.test.ts, stage-commands.test.ts, stage-edits.full.test.ts, stage-form.test.tsx, stage-permission-fields.test.tsx, stage-permissions.full.test.ts, stages-check.full.test.ts, template-link.test.ts

### shell/pipelines/flow/

- `condition-builder.tsx`: ConditionBuilderProps, ConditionBuilder
- `condition-commands.ts`: ConditionCommandChoice, NO_COMMAND, conditionCommandChoices, conditionCommandKeys, commandNote
- `condition-edits.ts`: TestPath, ConditionItem, StageTest, StageTestIs, DefinitionOfDoneIs, TestSubject, NEW_CONDITION, isGroup, testAt, withTestAdded, withGroupAdded, withoutTest, withTestReplaced, subjectOf, withSubject, withTestIs, withTimes, withCommandKey, withCombine
- `condition-words.ts`: RouteSource, STAGE_TEST_WORDS, PUBLISH_ONLY_TESTS, DEFINITION_OF_DONE_TEST_WORDS, WordsOptions, previousStageLabel, stageNameOrGone, testWords, groupWords, routeTargetName, routeWhen, routeRowWhen, limitMark, atMostWords, followedWhen
- `conflict-chain.ts`: conflictOnlyStages
- `converted-flow.ts`: isConvertedFlow, optionalStageSentences
- `converted-note.tsx`: ConvertedNote
- `elk-in-worker.ts`: elkInWorker
- `flow-add-menu.tsx`: FlowAddMenu
- `flow-auto-align.ts`: FlowCardSize, ElkLayout, AUTO_ALIGN_OPTIONS, alignGraph, alignedPositions, autoAligned, estimatedCardSize
- `flow-canvas.tsx`: FlowCanvasProps, FlowCanvas, FlowCanvasEdit
- `flow-checks.ts`: flowProblems
- `flow-editor-words.ts`: flowSummary, howToHint, addedHint, besideHint, movedInOrderHint, autoAlignedHint, AUTO_ALIGN_UNDONE, AUTO_ALIGN_FAILED, removedHint, onRouteHint, routeRemovedHint, drawnHint
- `flow-editor.tsx`: FlowEditorControls, useFlowEditorControls, FlowEditorProps, FlowEditor
- `flow-layout.ts`: FlowOrientation, NARROW_FLOW_WIDTH, orientationFor, FlowPoint, FlowBox, MeasuredStage, FlowMeasure, FlowLineLook, FlowLine, isMarked, lineMarkWords, FlowPath, FlowStartPath, FlowGridCell, narrowBands, FlowNarrowLayout, narrowLayout, listsRoutes, flowLines, FlowRoom, NO_ROOM, flowRoom, arrowHead, drawingStart, startPath
- `flow-line-highlight.ts`: FlowHighlightTarget, FlowLineHighlight, lineHighlight, isInFlow
- `flow-locked.tsx`: FlowLock, FlowLockedNote, FlowLockedFields, lockedTitle
- `flow-marks.ts`: FlowStageMarkTone, FlowStageMark, FlowStageMarks, FlowLocks, NO_LOCKS, FlowOverlay, FlowProgress, FlowTakenRoute
- `flow-model.ts`: ROUTE_BACK_LIMIT, FAILED_CONDITION, PUBLISH_RESULTS, RouteForm, MoveDirection, StageAddedToFlow, RoutesDrawn, RouteDrawn, LockedStages, NOTHING_LOCKED, stageNamed, asFlow, withStageAdded, frozenStages, canMoveStage, withStageMoved, withStagePositioned, FlowPositions, positionsOf, withPositions, stepInOrder, laterStages, isRouteBack, defaultLimit, limitOf, isFailureRoute, choiceCondition, choiceWordsOf, endedResults, endsCondition, routeFormOf, routesWithDrawn, routesWithAdded, formsToAdd, routesWithout, canMoveRouteAmong, routesMoved, routesWithTarget, routesWithLimit, routesWithCondition, withRouteDrawn, withRouteAdded, withRouteRemoved, canMoveRoute, withRouteMoved, withRouteTarget, withRouteLimit, withRouteCondition, withStageOnRoute, withStageRemovedFromFlow
- `flow-overview.tsx`: FlowOverviewProps, FlowOverview
- `flow-panel.tsx`: FlowPanelProps, FlowPanel
- `flow-pick.ts`: FlowPick, pickOfProblem, problemKey
- `flow-problem-alert.tsx`: FlowProblemAlert
- `flow-route-fields.tsx`: FlowRouteTarget, FlowRouteLimit
- `flow-route-panel.tsx`: FlowRoutePanel
- `flow-routes-out.tsx`: FlowRoutesOut
- `flow-snap.ts`: CARD_WIDTH, STAGE_GAP, GRID_STEP, END_SIZE, SNAP_REACH, CLEARANCE, FlowCard, FlowGuide, SnappedMove, SnapOptions, snapMove, ClearSpot, clearSpot, steppedPast, estimatedCardHeight, estimatedBox, freeSpotBeside, EndNeighbour, derivedEndPosition
- `flow-stage-card.tsx`: FlowStageCardProps, FlowStageCard
- `flow-stage-panel.tsx`: FlowStagePanel
- `flow-template-line.tsx`: FlowTemplateLine
- `flow-view.ts`: FlowCanvasEdit, stageProblemsOf, routeHasProblem, routeProblems, noneHoldsAsks, NONE_HOLDS_WORDS, routeName, routeLine, isPickedStage, isPickedRoute, ArrowStep, arrowStep
- `flow-viewport-context.ts`: FlowOverviewBlock, FlowOverviewShape, FlowViewportLink, FlowViewportContext, useFlowViewport
- `flow-viewport.tsx`: FlowViewportProps, FlowViewport
- `flow-zoom.ts`: FlowZoomView, FlowSize, FlowViewPoint, ZOOM_MIN, ZOOM_MAX, ZOOM_STEPS, NAMES_ONLY_BELOW, AT_START, clampZoom, namesOnlyAt, steppedZoom, clampedView, zoomedAround, pannedBy, fittedView, centredOn, withBoxInView, overflows, viewportHeight
- `office-flow-editor.tsx`: OfficeFlowEditorProps, OfficeFlowEditor
- `office-flow-edits.ts`: FlowEdited, FlowDraft, draftAfter, canvasEdited, stageMoved, routeDrawn, routeAdded, routeRemoved, stageAdded, stageOnRoute, stageRemoved
- `proposal-flow.ts`: ProposedStageRoutes, ProposalFlow, proposalFlow, layoutSentences, routeWhenAfterTarget, routesOutSentence, sourceOf, checkedSentence
- `task-flow-editor.tsx`: TaskFlowEditorProps, TaskFlowEditor
- `use-flow-drag.ts`: CardDrag, RouteDrag, FlowDrag, FlowDragging, FlowDragOptions, useFlowDrag
- `use-flow-measure.ts`: FlowView, useFlowMeasure, scaleOf, sameView
- `use-overview-choice.ts`: OVERVIEW_STORAGE_KEY, useOverviewChoice
- `use-route-drawing.ts`: ROUTE_DRAWING_STORAGE_KEY, ROUTE_DRAWING_WORDS, useRouteDrawing
- Tests: condition-edits.test.ts, condition-words.test.ts, flow-auto-align.test.ts, flow-canvas.full.test.tsx, flow-checks.test.ts, flow-editor.full.test.tsx, flow-layout.test.ts, flow-line-highlight.test.ts, flow-model.test.ts, flow-snap.test.ts, flow-zoom.test.ts, proposal-flow.test.ts, use-flow-measure.test.ts

### shell/pipelines/flow/flow-routes/

- `curves.ts`: curves
- `mark-spots.ts`: MarkRule, MarkedLine, MARK_AIR, markSpots
- `right-angles.ts`: rightAngles
- `route-drawer.ts`: PortSide, RouteDrawing, ROUTE_DRAWINGS, DEFAULT_ROUTE_DRAWING, LIMIT_MARK, RouteScene, DrawnRoute, DrawnRoutes, RoughDrawing, RouteDrawer
- `route-drawers.ts`: ROUTE_DRAWERS
- `route-ends.ts`: Side, OUTWARD, RouteEnd, RouteEnds, OWN_LOOP, EndOrder, endKey, routeEnds
- `route-fixtures.ts`: FixtureName, FIXTURE_NAMES, fixtureScene, gridScene
- `route-frame.ts`: FrameCard, FrameLine, RouteFrame, FramedRoute, routeFrame, drawnRoutes, unionOf, routesById
- `route-geometry.ts`: Pt, add, sub, times, distance, towards, right, bottom, centre, grown, boxAround, boxesOverlap, boxHolds, stretchInBox, stretchHitsBox, lineHitsBox, stretchesCross, crossingsOf, lengthOf, pointAlong, ShapePiece, RouteShape, straightShape, shapePoints, shapeHeading, shapePath, arrowAt
- `track-grid.ts`: Track, TrackAxis, PortTrack, LINES_APART, trackAxis, useTrack, isCrowded, portTrack, settleTracks
- `track-router.ts`: Heading, RIGHT, DOWN, LEFT, UP, isLevel, reversed, TrackGrid, trackGrid, nodeAt, columnOf, rowOf, WayEnd, Way, keepNode, keepCorner, takeWay, trackAlong, cornersOf, cheapestWay
- `way-round.ts`: CARD_CLEAR, CORNER_OUT, CROSSING, LINES_APART, WayEnd, WayAsked, CornerUses, ownBoxes, passesClear, wayRound, LaidLine, laidInArrivalOrder
- Tests: right-angles.test.ts, route-drawers.test.ts

### shell/project-filter/

- `in-other-projects-note.tsx`: InOtherProjectsNote
- `project-filter-choices.ts`: knownProjectFilter, showsProject, withProjectToggled, onlyProjectShown, onlyProject, projectFilterLabel, inOtherProjectsWords, Narrowed, narrowed
- `project-filter-menu.tsx`: ProjectFilterMenu
- `project-filter-store.ts`: PROJECT_FILTER_STORAGE_KEY, ProjectFilterStore, createProjectFilterStore
- `use-project-filter.ts`: ProjectFilterControls, useProjectFilter
- Tests: project-filter-choices.full.test.ts, project-filter-store.full.test.ts

### shell/repository-files/

- `repository-files-words.ts`: leftOutWords, emptyFolderWords, fileSizeWords, pathIn, folderOf, nameOf, foldersAbove, isMarkdownPath
- `repository-link.ts`: repositoryPathOf
- Tests: repository-link.full.test.ts

### shell/search/

- `search-options.ts`: searchWords, peopleMatching, SearchPick, SearchOption, SearchGroup, searchGroups, matchesInOtherProjects
- `top-bar-search.tsx`: TopBarSearch
- Tests: search-options.full.test.ts

### shell/shelf-tools/

- `open-link-dialog.tsx`: OpenLinkDialog
- `opened-file-window.tsx`: OpenedFileWindow
- `opened-file.ts`: OpenedFile, openFileOfTool
- `page-of-record.ts`: pageOfRecord
- `tool-link-to-open.ts`: linkToOpen
- `tool-links.ts`: LinkRule, ruleOfLink, openInNewTab, partsOfLink
- `use-focus-from-the-tool.ts`: useFocusFromTheTool
- `use-hold-presses.ts`: useHoldPresses
- `use-lies-in-tool-folder.ts`: useLiesInToolFolder

### shell/sub-agents-and-processes/

- `catch-up.ts`: Sequenced, CaughtUp, CatchUpStep, startingToRead, readingAgain, withPart, withRead
- `sub-agents-and-processes-line.tsx`: SubAgentsAndProcessesLine, SubAgentsAndProcessesLineOf
- `sub-agents-and-processes-view.tsx`: SubAgentsAndProcessesView
- `sub-agents-and-processes-window.tsx`: SubAgentsAndProcessesWindow
- `sub-agents-and-processes-words.ts`: LinePiece, LineWords, lineWords, lineText, listGroups, itemTitle, kindWords, STATE_WORDS, stateWords, secondLine, timeWords, contextWords, ranFor, ranWords, startedByWords, factWords, EndingTone, endingStrip, earlierOutputWords, earlierMessagesWords, sizeWords, whereWords
- `sub-agents-and-processes.fixtures.ts`: THREAD_ID, STARTED_AT, aSubAgent, aProcess, endedAfter, TestThreadEvents, TestService, outputEvent, messagesEvent, itemEvent
- `use-caught-up.ts`: StreamRead, CaughtUpStream, useCaughtUpStream
- `use-sub-agents-and-processes.ts`: useSubAgentsAndProcesses, listWithEvent
- Tests: catch-up.full.test.ts, sub-agents-and-processes-line.full.test.tsx, sub-agents-and-processes-view.full.test.tsx, sub-agents-and-processes-words.full.test.ts, use-sub-agents-and-processes.full.test.ts

### shell/test-instances/

- `open-test-instance-button.tsx`: OpenTestInstanceButton
- `test-build-qr-dialog.tsx`: ShownTestBuildLink, TestBuildQrDialog
- `test-instance-log-window.tsx`: TestInstanceLogWindow
- `test-instance-words.ts`: TEST_INSTANCE_STATE_WORDS, TEST_INSTANCE_STATE_TONES, NEEDS_RUN_ENVIRONMENT, isActive, needsRunEnvironment, isRemovable, isWorking, onDeviceWords, builtForWords, ITS_BUILD, reusingBuildWords, installsWords, FILES_REMOVED, qrTitle, QR_LINK_WORKS, QR_NEEDS_LAN_ADDRESS, qrRefusedTitle, shortCommit, instanceAddress, instanceMoment, instanceLine, NEWER_COMMITS, branchMovedPast, earlierWords, launchRefusedTitle, OTHER_ADDRESSES, OPEN_AT_HEADING, openRefusedTitle, stoppedToast, removeRefusedTitle, REMOVE_TEST_INSTANCE_TITLE, launchDisabledWhy, logTitle, launchedWords, LogLine, logLinesOf
- `test-target-launch-row.tsx`: TestTargetLaunchRow, NeedsRunEnvironmentNote, TestInstanceStateBadge
- `use-test-instance-actions.ts`: TestInstanceLaunching, TestInstanceActions, useTestInstanceActions
- `use-test-instance-into-view.ts`: useTestInstanceIntoView
- `use-test-instance-log.ts`: ReadLog, useTestInstanceLog
- Tests: test-instance-words.full.test.ts

### shell/usage-cap/

- `cap-readings.ts`: CapReading, capReadingsOf, uncappedEngines
- `usage-cap-sliders.tsx`: UsageCapSliders

### shell/work/

- `capture-idea-form.tsx`: CaptureIdeaForm, useCaptureIdea, CaptureIdeaActions, CaptureIdeaBody
- `create-dialog.tsx`: CreateDialog
- `drop-reason-field.tsx`: DropReasonKind, DropReasonDraft, NO_DROP_REASON, dropReasonOf, dropReasonWords, DropReasonField
- `drop-task-dialog.tsx`: DropTaskDialog, DropButton, useDroppingTask, WhatDroppingDoes
- `gate-actions.tsx`: ContinueRefused, SendingBack, useSendingBack, SendBackFields, useContinuingAtGate, ContinuingWithNotes, useContinuingWithNotes, ContinueNotesField
- `gate-card-words.ts`: gateQuestion, gateHeading, linesChanged, testsBeforeGate, testsFact, definitionOfDoneFact, YourStatement, StatementsAtTheCheck, statementsAtTheCheck, continueAtGateLabel, gateFactsLine, attachmentsOfThisRound, autoModeGateLines
- `gate-card.tsx`: GateCard
- `gate-statements.tsx`: GateStatements
- `gate-window.tsx`: GateStep, GateWindow
- `gate-words.ts`: WaitingGate, waitingGateOf, defaultSendBackTarget, SEND_BACK_WITH_NOTES, sendBackWords, CONTINUE_WITH_NOTES, continueNotesPlaceholder, continueLabel
- `idea-fields.tsx`: IdeaFields
- `initiative-progress.ts`: blockersOf, blockingTasksOf, canHoldBack, InitiativeProgress, initiativeProgress, progressWords
- `kind-field.tsx`: KindField, focusBugOutline
- `needs-you-list.tsx`: NeedsYouList
- `new-task-dialog.tsx`: NewTaskDraft, EMPTY_TASK_DRAFT, NewTaskForm, useNewTask, NewTaskDialog, NewTaskActions, NewTaskBody
- `off-board-task-badge.tsx`: OFF_BOARD_TASK, OffBoardTaskBadge
- `publish-a-branch-dialog.tsx`: PublishABranchDialog
- `publish-a-branch-words.ts`: PUBLISH_A_BRANCH, PUBLISH_A_BRANCH_BUTTON, PUBLISH_A_BRANCH_TEXT, PUBLISH_REFUSED, BRANCHES_UNREAD, PROJECT_LABEL, CHOOSE_PROJECT, NO_PROJECT_MATCHES, SOURCE_LABEL, TARGET_LABEL, SWAP, WHAT_TO_DO_LABEL, COMMITS_LABEL, COMMIT_MESSAGE_LABEL, STAGES_LABEL, PUBLISH_ALWAYS_RUNS, UNTICKED_STAGES_NOTE, USED_WHEN_MERGED, KEEP_COMMITS_MERGE_NOTE, CHOOSE_A_BRANCH, RETRY, WHAT_TO_DO_OPTIONS, whatToDoHint, COMMITS_OPTIONS, PairFigures, commitsHint, WRITE_A_COMMIT_MESSAGE, FINDING_PROJECT, READING_THE_CHOICES, CHOOSE_A_SOURCE, NO_PROJECT_TO_PUBLISH_IN, pipelineProblemTitle, PIPELINE_SETTING_LINK, publishingNotice, OPEN_THE_TASK, queuedNotice, notStartedNotice, PublishChoice, whyPublishDisabled
- `publish-a-branch.fixtures.ts`: aProject, PUBLISH_TASK, CHOICES
- `queue-reasons.ts`: QueueReason, queueReasonsOf, reasonsBesideBlockers, distinctShortReasons, usageReasonsOf, parkedWords
- `record-tab.ts`: RecordTab, RECORD_ELEMENT_ID, recordTabOf
- `shape-idea-dialog.tsx`: IdeaShapeChoice, ShapeIdeaDialog
- `tag-words.ts`: tagOf, withTag, tagsInUse
- `tags-input.tsx`: TagsInput
- `task-state-badge.tsx`: TaskStateBadge, PriorityIcon, PriorityGlyph, KindMark, KindGlyph
- `usage-estimate-line.tsx`: UsageEstimateLine, useUsageEstimate
- `usage-estimate-words.ts`: MEASURES, MEASURE_LABELS, usageEstimateWords
- `use-idea-planning.ts`: useIdeaPlanning, useOnPlanned
- `use-planner.ts`: usePlanner
- `use-work-section-counts.ts`: WorkSectionCounts, useWorkSectionCounts, sectionCountWords
- `waiting-on-you.ts`: waitsOnYou, waitsOnYouInItsState, useWaitingOnYou, useWaitingOnYouInItsState
- `work-section-counts.ts`: ShownByProjectFilter, openTasksCount, openInitiativesCount, openPullRequestsCount, newIdeasCount, isGoingOn, goingOnExperimentsCount, activeRoadmapsCount, runningCiRunsCount
- `work-words.ts`: TASK_STATE_NAMES, STOPPED, PausedHold, taskStateWords, Archived, isArchived, isOnBoard, canBeArchived, NOT_STARTED, TASK_STATE_TONES, PRIORITY_NAMES, PRIORITY_ICONS, KIND_NAMES, KIND_ICONS, KIND_PLURALS, kindDefaultWords, BUG_DESCRIPTION_OUTLINE, BUG_OUTLINE_CURSOR, descriptionForKind, authorName, creatorName, DefinitionOfDoneReports, reportedMetCount, YOURS_TO_CHECK, projectIdsOfIdea, statementsOf
- Tests: create-dialog.test.tsx, drop-task-dialog.test.tsx, gate-card-words.full.test.ts, gate-words.full.test.ts, new-task-dialog.test.tsx, publish-a-branch-dialog.test.tsx, queue-reasons.full.test.ts, record-tab.test.ts, tag-words.full.test.ts, usage-estimate-words.full.test.ts, waiting-on-you.full.test.ts, work-section-counts.full.test.ts, work-words.full.test.ts

### shell/workstation/

- `workstation-figure.tsx`: WorkstationFigure
- `workstation-history.ts`: HISTORY_LENGTH, WorkstationRead, withRead, readOf, useWorkstationHistory
- `workstation-panel.tsx`: WorkstationPanel
- `workstation-sparkline.tsx`: WorkstationSparkline
- `workstation-words.ts`: MEASURING, percentWords, cpuUseWords, coresWords, bytesWords, speedWords, loadAverageWords, temperatureWords, uptimeWords, LoadLevel, loadLevel, temperatureLevel, shareOf
- Tests: workstation-figure.full.test.tsx, workstation-history.full.test.ts, workstation-words.full.test.ts
