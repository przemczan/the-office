# Files of `apps/web/src/surfaces/settings`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `settings-page.tsx`: SettingsPage

## drop-reasons/

- `drop-reasons-section.tsx`: DropReasonsSection
- Tests: drop-reasons-section.test.tsx

## duties/

- `duties-section.tsx`: DutiesSection
- Tests: duties-section.full.test.tsx

## engines/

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

## files-spaces/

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

## first-run-setup/

- `first-run-setup-page.tsx`: FirstRunSetupPage
- `first-run-setup-steps.ts`: FIRST_RUN_SETUP_STEPS, FirstRunSetupStep, FIRST_RUN_SETUP_STEP_NAMES, firstRunSetupStepOf, stepAfter

## mcp-servers/

- `add-mcp-server-dialog.tsx`: AddMcpServerDialog
- `edit-mcp-server-dialog.tsx`: EditMcpServerDialog
- `mcp-server-draft.ts`: McpServerDraft, NEW_MCP_SERVER, NEW_SERVER_VALUE, draftOfServer, draftOfPasted, newMcpServerOf, mcpServerEditOf, withSecret, withSecretValue, secretValueSet, connectionLine, serverValuesLine
- `mcp-server-fields.tsx`: McpServerFields
- `mcp-servers-section.tsx`: McpServerDialog, McpServersSection
- `review-mcp-server-dialog.tsx`: ReviewMcpServerDialog
- Tests: mcp-server-draft.full.test.ts

## office-identity/

- `github-card.tsx`: GitHubCard
- `hosts-cards.tsx`: HostsCards
- `office-identity-section.tsx`: OfficeIdentitySection
- `regenerate-ssh-key-dialog.tsx`: RegenerateSshKeyDialog
- `ssh-key-words.ts`: maskedPublicKey
- Tests: github-card.test.tsx, ssh-key-words.full.test.ts

## office-instructions/

- `drawn-parts-card.tsx`: DrawnPartsCard
- `office-instructions-section.tsx`: OfficeInstructionsSection
- Tests: drawn-parts-card.full.test.tsx, office-instructions-section.full.test.tsx

## office-limits/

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

## pipelines/

- `library-pipeline-form.tsx`: LibraryPipelineForm
- `linked-stages-card.tsx`: LinkedStagesCard
- `pipelines-section.tsx`: PipelinesSection
- `proposed-library-edit.ts`: ProposedLibraryEdit, useProposedLibraryEdit
- `stage-template-form.tsx`: StageTemplateOpened, StageTemplateForm
- Tests: library-pipeline-form.full.test.tsx, pipelines-section.test.tsx

## prompt-templates/

- `prompt-template-form.tsx`: PromptTemplateForm
- `prompt-template-words.ts`: DOMAIN_LABELS, VARIABLE_KIND_LABELS, domainsOf, variableUsage, fieldUsage, problemLine, savedLine, overLimit, PROMPT_TEMPLATE_LIMIT_WORDS
- `prompt-templates-section.fixtures.tsx`: BRIEF, GREETING, summaryOf, ShownSection, unmountSection, shownSection
- `prompt-templates-section.tsx`: STORED_PROBLEMS_MARK, PromptTemplatesSection
- Tests: prompt-template-words.full.test.ts, prompt-templates-section.full.test.tsx, prompt-templates-section.test.tsx

## signing-in/

- `google-client-card.tsx`: GoogleClientCard
- `openid-connect-provider-card.tsx`: OpenIdConnectProviderCard
- `signing-in-section.tsx`: SigningInSection
- Tests: google-client-card.test.tsx, openid-connect-provider-card.test.tsx

## skills/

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

## telemetry/

- `telemetry-card.tsx`: TelemetryCard
- `telemetry-section.tsx`: TelemetrySection
- Tests: telemetry-card.test.tsx

## tool-shelf/

- `move-of-tool-folders.tsx`: MoveOfToolFolders, LeftoversCard
- `move-tool-folders-dialog.tsx`: MoveToolFoldersDialog
- `tool-folders-card.tsx`: ToolFoldersCard
- `tool-shelf-section.tsx`: ToolShelfSection
- `tool-shelf-words.ts`: ToolWithFolder, ToolsFolderSet, TOOLS_FOLDER, TOOLS_FOLDER_NOTE, NO_TOOLS_FOLDER, CHOOSE_A_FOLDER, CHOOSE_ANOTHER, TRY_AGAIN, UNREACHABLE_NOTE, TOOLS_FOLDER_GONE, TOOLS_FOLDER_GONE_NOTE, TOOL_FOLDERS, NO_TOOL_FOLDER, REMOVED, SETTING_WORDS, NOTHING_CHANGED, MOVE_PROGRESS, CANCEL, CANCEL_NOTE, MOVE_THE_REST, LEFTOVERS, LEFTOVERS_NOTE, toolsFolderSetToast, cantBeReachedWords, alreadyToolsFolderWords, rootFolderWords, insideToolFolderWords, sumWords, troubleWords, movableOf, moveTitle, moveThemWords, moveWords, movingTitle, movingNowWords, movedTitle, stayedWords, goneWords, leftoverTitle
- `tools-folder-card.tsx`: ToolsFolderCard
- `use-tools-folder-change.ts`: useToolsFolderChange, useTryStorageAgain
- Tests: tool-shelf-section.test.tsx

## updates/

- `restart-scheduling.ts`: useRestartScheduling
- `updates-section.tsx`: UpdatesSection
- `updates-words.ts`: versionWords, installWords, installNote, lastResultWords, waitingWords
- Tests: updates-section.test.tsx, updates-words.full.test.ts

## users/

- `add-user-dialog.tsx`: AddUserDialog
- `new-one-time-password-dialog.tsx`: NewOneTimePasswordDialog
- `one-time-password-shown.tsx`: OneTimePasswordShown
- `remove-user-dialog.tsx`: RemoveUserDialog
- `users-section.tsx`: UsersSection
- `users-words.ts`: UserStanding, standingOf
- Tests: users-section.test.tsx
