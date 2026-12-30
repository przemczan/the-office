# Settings surface: map

## Owns

- Settings (`settings-page.tsx`, the shell's `SectionLayout`): Pipelines and Stage templates (`pipelines/`), Skills (`skills/`), MCP servers (`mcp-servers/`), Engines (`engines/`: Defaults, Stand-in Engines, each kind's fields, accounts, models, Window starts, removal), Office limits (`office-limits/`: tabs At once, Usage, Context policy, Services, Keeping, in `?tab=`).
- Files spaces (`files-spaces/`): the list, a Files space's head and state, its Storage card per kind, the change-storage window, the copy card, Project spaces here, Remove.
- Tool shelf (`tool-shelf/`): the tools' folder and its choice, every tool's own folder, the ask before they move, the move while it runs or ended with some left, and what it couldn't remove.
- Also: Duties (`duties/`), Office instructions, with the Drawn parts switch (`office-instructions/`), Prompt templates (`prompt-templates/`), Drop reasons (`drop-reasons/`), Office identity (`office-identity/`), Users (`users/`), Signing in (`signing-in/`), Telemetry (`telemetry/`), Updates (`updates/`), and First-run setup (`first-run-setup/`, drawn outside the shell at `/setup`).

## Talks to

- The service through `src/api/` (see [the web app's map](../../MAP.md)); the shell's Pipelines kit and flow editor, `OfficeProposalOnFlow`, `EngineTypeAccountFields`, `StandInEngineRows`, `secret-value-input.tsx`, engine and duty words.
- The tools' folder's routes through `api/shelf-tools-folder.ts`, whose marks also tell the Remove window of a Files space how many tools keep files in it. The folder is picked in the shell's Files space picker (`set-tools-folder`).

## Traps

- Tool shelf: the picker hands its folder over and closes while a tool has a folder, as the move is asked first; with none (or only gone ones) it sets the folder itself. Each write's answer replaces the cached read (`useToolsFolderChange`).
- Tool shelf: a Files space's state shows there too, so it reads again on `files-space.changed`; the folder's reads sit below the Tool shelf's key, so a tool's change reads them again.
- Each read of an MCP server's review starts or calls the server: `mcpServerQueries.review` sits outside the library's key, is read once per open review and dropped on close; only `mcp-server.changed` refreshes an open one.
- The grid's rows are levels of the service's kinds tree, keyed as the service keys them: a kind added there needs its row here.
- The library's check gives problems (hold Save) and flags (don't); the Pipeline rows' warning comes from one library check (`GET /pipelines/library/needs-fixing`).
- A Save, Duplicate or Remove awaits only the list (`refreshPipelineList`, exact): awaiting the `["pipelines"]` prefix would hold the address behind every check.
- Saving a Stage template changes no Stage; applying its edit does, to the ticked linked Stages; the dialog decides what changed from the template as it opened (`fieldsChanged`).
- `skill.used` refetches the library list alone, by exact key.
- Secrets and keys never come back: drafts leave them out (keeping them) unless typed or removed.
- Files spaces: a changed place (kind, or a setting but `accessKeyId`, `userName`, `domain`, or the root folder; as the service's `changesPlace`) opens the change-storage window before sending, since the service refuses it without `files` and has no check-only route.
- Every 422 of a Files space's storage shows as "The storage didn't pass the check" with the service's reasons. A rename saves first, then the storage, stopping at a refusal.
- Engines are edited as one draft; Save sends only what changed, one request per engine or setting (`saveStepsOf`, stopping at a refusal), and every re-read rebases the draft (`rebasedDraft`), so the user's changes stay and another person's show. `engine.window-start-changed` and `engine.account-changed` re-read exactly.
- A saved default model no longer listed stays as "<model> · No longer offered".
- Drop reasons: the list's order is the service's (last used first); `drop-reasons.changed` re-reads it, and the Drop window's pick follows a rename and lets go of a removal.
- Test instance ports are checked with contracts' `testInstanceSettingsSchema` before sending; refusals mark their field.
- Office limits: the run environments' limits, the test instances' settings and the Android emulators' are each saved whole by one route, their fields on two tabs (At once, Services); every change builds its set from the query cache as it sends (`whole-set-saves.ts`), never from what its card drew, and both cards wait while either sends.
- Office limits › Usage: a measure saves as it is ticked; each engine's caps save on their own (`engineCapsSaveOf`, only the kinds changed). The drafts live in the section (`useEngineCapsDrafts`), so they stay and mark the tab while another is open; each read rebases them (`rebasedDrafts`), and a Save resets only its engine (`draftsAfterSave`).
- Settings is a `SectionLayout` that folds on a phone: `showingOpen` is true off `/settings`, and the bare address shows the menu alone (`OpensFirstSection`); tables use `DataTable narrow="stacked-rows"`.

## Spec

- [screens/settings.md](../../../../../docs/spec/screens/settings.md), [screens/pipeline-flow-editor.md](../../../../../docs/spec/screens/pipeline-flow-editor.md), [2.3.5 Library](../../../../../docs/spec/2.3.5-library.md), [2.6 Skills](../../../../../docs/spec/2.6-skills.md)
- [5.4.5 Engines and cascade](../../../../../docs/spec/5.4.5-engines-and-cascade.md), [5.4.6 Stand-in Engines](../../../../../docs/spec/5.4.6-stand-in-engines-and-usage-windows.md), [2.10 Users and signing in](../../../../../docs/spec/2.10-users-and-signing-in.md), [2.17 Storage](../../../../../docs/spec/2.17-files-space.md#storage)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Files

### ./

- `settings-page.tsx`: SettingsPage

### drop-reasons/

- `drop-reasons-section.tsx`: DropReasonsSection
- Tests: drop-reasons-section.test.tsx

### duties/

- `duties-section.tsx`: DutiesSection
- Tests: duties-section.full.test.tsx

### engines/

- `api-endpoint-fields.tsx`: ApiEndpointFields
- `claude-code-engine-account.tsx`: ClaudeCodeEngineAccount
- `claude-code-engine-fields.tsx`: ClaudeCodeEngineFields
- `codex-engine-account.tsx`: CodexEngineAccount
- `codex-engine-fields.tsx`: CodexEngineFields
- `copilot-cli-engine-account.tsx`: CopilotCliEngineAccount
- `copilot-cli-engine-fields.tsx`: CopilotCliEngineFields
- `defaults-card.tsx`: OFFICE_DEFAULT_HINT, DefaultsCard
- `engine-account-words.ts`: engineAccountLine, codexAccountLine, copilotCliAccountLine, geminiCliAccountLine
- `engine-api-key-form.tsx`: EngineApiKeyForm
- `engine-detail.tsx`: EngineDetail
- `engine-effort-field.tsx`: DEFAULT_EFFORT_HINT, EngineEffortField
- `engine-list-words.ts`: EngineSelection, EngineTab, engineSelectionsOf, engineAt, draftedIdAt, withEngineChanged, withoutEngine, shownSelection, sameSelection, EngineGroup, ENGINE_GROUP_TITLES, engineGroupsOf, engineTabsOf, ENGINE_TAB_LABELS, engineCalled, SignedInEngine, signedInEngineSummary, apiEndpointSummary, pricedModelsAt, pricesHoldSave, engineProblem, saveHeldBy
- `engine-list.tsx`: EngineRow, EngineList
- `engine-model-field.tsx`: DefaultModelField, EngineModelsRefresh
- `engine-model-words.ts`: modelsListedWords
- `engine-prices.tsx`: PriceFields, ClaudeModelPrices, CodexModelPrices, PerEngineModelPrices, ApiEndpointModels
- `engine-removal-words.ts`: movedReferencePlace, endedStateOf, movedReferenceChange, suggestedReplacement, removalTypeNotes
- `engine-settings-draft.ts`: EngineSettingsDraft, WindowStartDraft, PricedModel, Drafted, DraftedEndpoint, DraftedEngines, draftOf, windowStartAt, withWindowStart, setTimeProblems, windowStartProblem, windowStartSettingsOf, savedApiEngines, offeredModelKey, draftedEngines, modelListOf, ListingEngineEdit, engineModelsOf, defaultModelNoLongerOffered, defaultModelChoicesOf, isCodexModel, claudeModelsOf, codexModelsOf, offeredModelsOf, modelsOf, priceTextIn, saveHeldInDraft, switchSizeProblem, switchSizeOf, StandInChoice, standInsOf, withOfferedDefaultModel, offeredDefaultModel, newClaudeCodeEngine, newCodexEngine, newCopilotCliEngine, newGeminiCliEngine, SavedEngineChoice, savedEnginesOf, officeDefaultChoicesOf, withOfficeDefaultType, draftChanged, NEW_API_ENDPOINT, KeyOnSave, keyOnSave, KEY_ON_SAVE_WORDS, searchEndpointOf
- `engine-settings-save.ts`: EngineSettingsStep, saveStepsOf, standInStepsOf, rebasedDraft, EngineSettingsSaveOutcome, savedSteps, withoutAdded
- `engines-section.tsx`: EnginesSection
- `gemini-cli-engine-account.tsx`: GeminiCliEngineAccount
- `gemini-cli-engine-fields.tsx`: GeminiCliEngineFields
- `model-price-fields.ts`: PRICE_KINDS, PriceKind, PRICE_KIND_LABELS, ModelPriceText, NO_PRICE_TEXT, priceTextOf, priceFieldProblem, priceOf
- `remove-engine-dialog.tsx`: RemoveEngineDialog
- `stand-in-engines-card.tsx`: STAND_IN_ENGINES_NOTE, NO_STAND_IN_ENGINE_YET, StandInEnginesCard
- `window-start-fields.tsx`: WindowStartFields
- `window-start-words.ts`: WINDOW_START_SKIP_REASON_WORDS, timesInWords, nextStartWords, lastWords, nextWholeHourIn
- Tests: claude-code-engine-account.test.tsx, engine-account-words.full.test.ts, engine-list-words.full.test.ts, engine-model-words.full.test.ts, engine-removal-words.full.test.ts, engine-settings-draft.full.test.ts, engine-settings-save.test.ts, model-price-fields.full.test.ts, stand-in-engines-card.test.tsx, window-start-fields.test.tsx, window-start-words.full.test.ts

### files-spaces/

- `copy-card.tsx`: CopyCard
- `files-space-detail.tsx`: FilesSpaceDetail
- `files-space-dialogs.tsx`: ChangeStorageDialog, RemoveFilesSpaceDialog
- `files-space-save.ts`: FilesSpaceSaveStep, saveStepsOf, asksWhatHappensToTheFiles, FilesSpaceSaveOutcome, savedSteps, savedWords, STORAGE_CHECK_FAILED, NAME_NOT_SAVED, refusalTitleOf
- `files-space-storage-draft.ts`: LocalFolderChoice, FilesSpaceDraft, STORAGE_KIND_WORDS, NEW_FILES_SPACE_DRAFT, draftOf, storageOf, credentialSet, draftProblems, newFilesSpaceOf, storageChangeOf, StorageChangeKind, storageChangeKindOf, nameChanged, draftChanged, rootFolderWords
- `files-space-words.ts`: FILES_SPACES_LIST, ADD_A_FILES_SPACE, ALL_FILES_SPACES, NO_FILES_SPACE_YET, OPEN_IN_FILES_SPACES, NO_PROJECT_SPACE_HERE, BEING_COPIED, CHECKING_THE_STORAGE, COPY_PROGRESS, UNREACHABLE, COMPOSE_FOLDER_HINT, reachableWords, copiedOfWords, copyNotFinishedWords, readOnlyWhileCopiedWords, removeTitleOf, removeWords, toolsKeepFilesWords, changeStorageTitleOf, copyTheFilesThereWords, USE_WHAT_IS_THERE_WORDS
- `files-spaces-section.tsx`: FilesSpacesSection
- `files-spaces-settings.fixtures.ts`: LOCAL_FILES_SPACE, S3_FILES_SPACE, SMB_FILES_SPACE
- `new-files-space-form.tsx`: NewFilesSpaceForm
- `storage-fields.tsx`: StorageFields, CredentialField
- Tests: copy-card.test.tsx, files-space-save.test.ts, files-space-storage-draft.full.test.ts, files-spaces-section.test.tsx

### first-run-setup/

- `first-run-setup-page.tsx`: FirstRunSetupPage
- `first-run-setup-steps.ts`: FIRST_RUN_SETUP_STEPS, FirstRunSetupStep, FIRST_RUN_SETUP_STEP_NAMES, firstRunSetupStepOf, stepAfter

### mcp-servers/

- `add-mcp-server-dialog.tsx`: AddMcpServerDialog
- `edit-mcp-server-dialog.tsx`: EditMcpServerDialog
- `mcp-server-draft.ts`: McpServerDraft, NEW_MCP_SERVER, NEW_SERVER_VALUE, draftOfServer, draftOfPasted, newMcpServerOf, mcpServerEditOf, withSecret, withSecretValue, secretValueSet, connectionLine, serverValuesLine
- `mcp-server-fields.tsx`: McpServerFields
- `mcp-servers-section.tsx`: McpServerDialog, McpServersSection
- `review-mcp-server-dialog.tsx`: ReviewMcpServerDialog
- Tests: mcp-server-draft.full.test.ts

### office-identity/

- `github-card.tsx`: GitHubCard
- `hosts-cards.tsx`: HostsCards
- `office-identity-section.tsx`: OfficeIdentitySection
- `regenerate-ssh-key-dialog.tsx`: RegenerateSshKeyDialog
- `ssh-key-words.ts`: maskedPublicKey
- Tests: github-card.test.tsx, ssh-key-words.full.test.ts

### office-instructions/

- `drawn-parts-card.tsx`: DrawnPartsCard
- `office-instructions-section.tsx`: OfficeInstructionsSection
- Tests: drawn-parts-card.full.test.tsx, office-instructions-section.full.test.tsx

### office-limits/

- `android-emulators-card.tsx`: AndroidEmulatorsCard
- `at-once-tab.tsx`: FEWER_RUN_ENVIRONMENTS, useFewerRunEnvironments, AtOnceTab, AtOnceCard
- `context-policy-tab.tsx`: ContextPolicyTab
- `engine-caps-card.tsx`: capFieldLabel, EngineCapsCard
- `engine-caps-drafts.ts`: EngineCapsDrafts, useEngineCapsDrafts
- `files-spaces-card.tsx`: gbWords, uploadSizeLimitOf, daysWords, FilesSpacesCard
- `in-use-panel.tsx`: InUsePanel, NowLine, NowFigure
- `keeping-tab.tsx`: KeepingTab
- `limit-row.tsx`: LimitCard, LimitRow
- `office-limits-section.tsx`: OfficeLimitsSection
- `office-limits-tabs.ts`: OFFICE_LIMITS_TABS, OfficeLimitsTab, OFFICE_LIMITS_TAB_LABELS, OfficeLimitsSearch, officeLimitsSearchOf, openTabOf, tabAfterKey
- `services-tab.tsx`: ServicesTab, TestInstanceProblems
- `test-instance-settings-draft.ts`: TestInstanceSettingsField, SettingsProblem, PortDrafts, portDraftsOf, settingsWithPorts, problemsOfRefusal, portCountWords, idleWords
- `usage-caps-words.ts`: CapLevel, CapReading, EngineUse, NOT_READ_YET_WORDS, NO_USAGE_WINDOWS, dollarsWords, capReadingOf, EngineStanding, engineStandingOf, offNoteOf, measuresSavedWords, waitingForCapWords
- `usage-settings-draft.ts`: CapKind, CAP_KINDS, CAP_MEASURES, isWindowCap, CapsText, capsTextOf, capTextOf, withCapText, capOf, capFieldProblem, capNumberOf
- `usage-settings-save.ts`: EngineCapsSave, engineCapsSaveOf, savedCapsOf, rebasedDrafts, draftsAfterSave
- `usage-tab.tsx`: UsageTab
- `use-meter.tsx`: nearLimit, fillOf, UseMeter
- `whole-set-saves.ts`: runEnvironmentSetFrom, testInstanceSetFrom, androidEmulatorSetFrom, WholeSetSave, useRunEnvironmentLimitsSave, useTestInstanceSettingsSave, useAndroidEmulatorSettingsSave
- Tests: android-emulators-card.test.tsx, at-once-tab.test.tsx, files-spaces-card.test.tsx, office-limits-tabs.test.ts, test-instance-settings-draft.test.ts, usage-caps-words.test.ts, usage-settings-draft.full.test.ts, usage-settings-save.test.ts, usage-tab.test.tsx, whole-set-saves.test.ts

### pipelines/

- `library-pipeline-form.tsx`: LibraryPipelineForm
- `linked-stages-card.tsx`: LinkedStagesCard
- `pipelines-section.tsx`: PipelinesSection
- `proposed-library-edit.ts`: ProposedLibraryEdit, useProposedLibraryEdit
- `stage-template-form.tsx`: StageTemplateOpened, StageTemplateForm
- Tests: library-pipeline-form.full.test.tsx, pipelines-section.test.tsx

### prompt-templates/

- `prompt-template-form.tsx`: PromptTemplateForm
- `prompt-template-words.ts`: DOMAIN_LABELS, VARIABLE_KIND_LABELS, domainsOf, variableUsage, fieldUsage, problemLine, savedLine, overLimit, PROMPT_TEMPLATE_LIMIT_WORDS
- `prompt-templates-section.fixtures.tsx`: BRIEF, GREETING, summaryOf, ShownSection, unmountSection, shownSection
- `prompt-templates-section.tsx`: STORED_PROBLEMS_MARK, PromptTemplatesSection
- Tests: prompt-template-words.full.test.ts, prompt-templates-section.full.test.tsx, prompt-templates-section.test.tsx

### signing-in/

- `google-client-card.tsx`: GoogleClientCard
- `openid-connect-provider-card.tsx`: OpenIdConnectProviderCard
- `signing-in-section.tsx`: SigningInSection
- Tests: google-client-card.test.tsx, openid-connect-provider-card.test.tsx

### skills/

- `add-skill-dialog.tsx`: AddSkillDialog
- `edit-skill-dialog.tsx`: EditSkillDialog
- `review-skill-dialog.tsx`: ReviewSkillDialog
- `skill-fields.tsx`: SkillFields, SkillFileInput, useSkillSaved
- `skill-labels.ts`: skillSourceLabel, skillVersionLabel, STATE_BADGES, holdersLabel, updateLabel, offersUpdate, waitingLine, inReviewOrder
- `skills-section.tsx`: SkillDialog, SkillsSection
- `update-skill-dialog.tsx`: UpdateSkillDialog
- `upload-version-dialog.tsx`: UploadVersionDialog
- `who-has-it-dialog.tsx`: WhoHasItDialog
- Tests: skills-section.full.test.tsx, who-has-it-dialog.full.test.tsx

### telemetry/

- `telemetry-card.tsx`: TelemetryCard
- `telemetry-section.tsx`: TelemetrySection
- Tests: telemetry-card.test.tsx

### tool-shelf/

- `move-of-tool-folders.tsx`: MoveOfToolFolders, LeftoversCard
- `move-tool-folders-dialog.tsx`: MoveToolFoldersDialog
- `tool-folders-card.tsx`: ToolFoldersCard
- `tool-shelf-section.tsx`: ToolShelfSection
- `tool-shelf-words.ts`: ToolWithFolder, ToolsFolderSet, TOOLS_FOLDER, TOOLS_FOLDER_NOTE, NO_TOOLS_FOLDER, CHOOSE_A_FOLDER, CHOOSE_ANOTHER, TRY_AGAIN, UNREACHABLE_NOTE, TOOLS_FOLDER_GONE, TOOLS_FOLDER_GONE_NOTE, TOOL_FOLDERS, NO_TOOL_FOLDER, REMOVED, SETTING_WORDS, NOTHING_CHANGED, MOVE_PROGRESS, CANCEL, CANCEL_NOTE, MOVE_THE_REST, LEFTOVERS, LEFTOVERS_NOTE, toolsFolderSetToast, cantBeReachedWords, alreadyToolsFolderWords, rootFolderWords, insideToolFolderWords, sumWords, troubleWords, movableOf, moveTitle, moveThemWords, moveWords, movingTitle, movingNowWords, movedTitle, stayedWords, goneWords, leftoverTitle
- `tools-folder-card.tsx`: ToolsFolderCard
- `use-tools-folder-change.ts`: useToolsFolderChange, useTryStorageAgain
- Tests: tool-shelf-section.test.tsx

### updates/

- `restart-scheduling.ts`: useRestartScheduling
- `updates-section.tsx`: UpdatesSection
- `updates-words.ts`: versionWords, installWords, installNote, lastResultWords, waitingWords
- Tests: updates-section.test.tsx, updates-words.full.test.ts

### users/

- `add-user-dialog.tsx`: AddUserDialog
- `new-one-time-password-dialog.tsx`: NewOneTimePasswordDialog
- `one-time-password-shown.tsx`: OneTimePasswordShown
- `remove-user-dialog.tsx`: RemoveUserDialog
- `users-section.tsx`: UsersSection
- `users-words.ts`: UserStanding, standingOf
- Tests: users-section.test.tsx
