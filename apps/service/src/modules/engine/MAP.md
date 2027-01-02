# Engine: module map

## Owns

- The engines Settings › Engines lists (`engines`: id from the name, kind `claude-code` (with `-p`), `codex`, `copilot-cli`, `gemini-cli`, `openai-compatible-api`), the Office default, Default effort, Stand-in Engines and `askBeforeSwitchAbove` (`engine_settings`), Model prices (`model_prices`), model lists (`engine_model_lists`), Window starts (`engine_window_starts`).
- Saving one engine or setting at a time (`EngineSettingsService.add`, `changeEngine`, `changeSettings`, `placeStandIn`, `removeStandIn`; handlers in `engine-settings-handlers.ts`), removal with reference moves (`remove`, `removalPreview`), `ENGINES_OFFICE_ACTIONS`; accounts and sign-in per kind (`EngineAccounts`, `EngineAccountsModule`).
- The `AgentEngine` port and its adapters (`AgentEngines`), `EngineSessions` (start, resume, carry, capabilities, stand-ins), the Office rules hook, `OfficeToolRegistry` and `officeActionTool`, usage windows (`UsageWindowState`, `UsageWindowChecks`, `usage_window_samples`, `engine_day_usage`), engine call telemetry (`EngineCallSpans`).
- `engineToRunOn` and `engineThroughStandIns` (`domain/stand-in-engines.ts`); `index.domain.ts` re-exports the pure values other domains use.

## Talks to

- Prompt templates (`ENGINE_PROMPT_TEMPLATES`, loaded once per `open()`), Busy work (each Agent turn); otherwise no module. Office updates imports Engine, never the reverse. It never reads Skills: Skills counts `SkillCalled`.
- Others register into it: Office tools (`OfficeToolRegistry`), Save checks (`EngineSettingsChecks`, People's capability check), removal moves (`EngineReferenceMoves`: Projects, Work); Conversations fills `OfficeToolRuling`; Files registers the local-disk Files space roots, and Experiments is to register the final checks' data folders (`RefusedFolders`).
- People, Projects and Work hold `EngineReferenceLock` over their saves of an engine reference.

## Traps

- Adapters stay apart: each engine type's folder imports only itself, `shared/` and engine-neutral adapters (`office-rules/`, `mcp-servers/`, `skills/`); only `agent-sdk/` and `claude-code-p/` share `claude-code/`. Lint `office/module-boundaries` enforces it.
- `OfficeToolRegistry.named(names, ruling)` requires an `OfficeToolRuling` and wraps every `run`: no adapter builds an unruled tool. A new action is declared once as an Office action ([the module template](../../../docs/module-template.md)).
- An action's `draft` fingerprint must hold every field the handler reads and writes. The `list_office_tools`/`call_office_tool` pair is unruled; only its inner call is.
- `EngineReferenceLock` is one key over `KeyedLocks` (one process), re-entrant along the async chain: publish `EngineRemoved`/`EngineAdded` after `holding` returns; take no other lock under it. Each save writes every engine back with its key, so key setters run under the lock; each save builds its change from the settings read under the lock (`kept`), never from a copy read before.
- A new engine never takes a listed id; contracts' `engineIdFor` mirrors the service's. Tests give engines ids of their own (`RemovedEngineUsage` forgets shared rows). Engine settings are shared: tests use `EngineSettingsForTests`.
- Engine folders share `engines/`; each adapter's startup clean-up weighs every kind in `KINDS_WITH_A_FOLDER`, or it removes the other kinds' folders. `removeEngineConfigFolder` refuses anything not directly in `engines/`.
- Rollback: the release before can't read `codex` (0160), `copilot-cli` (0173) or `gemini-cli` (0177) rows; `office_default_model` is still written.
- Secrets: `CodexApiKey`, `PastedToken`, `AnthropicApiKey` and friends are redacted until `reveal()`; `toEqual` holds any two keys equal. `SessionOptions.mcpServers` carries Server values: never log or keep options; Server values never go on a command line or in the environment (owner-only `McpConfigFile`).
- `apiKeyHelper` goes in session settings only, naming the key file; `auth status` can't see a key-signed folder, so `account` reads the key file. A pasted token is told by `refreshToken: null` in `.credentials.json`.
- Claude Code logins are exclusive under `loginChanges`. `EngineAccountsModule` is held by `AppModule` only; tests override `ClaudeCodeAccounts`, `CodexAccounts`, `CopilotCliAccounts`; the end-to-end service binds the `StandIn…Accounts`.
- Strict MCP config is always on (a Project's `.mcp.json` would otherwise start). The API loop judges an MCP call once, before it runs; Office tools are judged again as they run.
- The Office rules hook is the only fence of Read/Grep/Glob (the engine's read fence is off). `readableInSecrets` is an allow-list (`engines/<id>/projects/` only); a session's own `tool-results/` there is one of its `readableFolders`. Workstation sessions judge secrets before their own folders (`SecretPaths.byPath`).
- `SessionRules.filesSpaceRoots` and `secretFolders` are functions read at each check, never lists kept at session start: a newly saved folder is refused at once. Every engine but the scripted one passes `RefusedFolders` to `sessionOfficeRules`.
- The container runtime deny's accepted limit: an indirect call (an npm script running `docker compose`) passes ([docs/container-runtime.md](../../../../../docs/container-runtime.md)). A new writing program goes in `WRITING_PROGRAMS`, a path-valued option in `PATH_VALUED`.
- `.devcontainer/` writes are refused naming `WRITE_RUN_ENVIRONMENT_DEFINITION_TOOL` (declared in `office-rules.ts`).
- Codex: the MCP endpoint lists tools without annotations (a read-only annotation would run unjudged); its token goes only in the `Authorization` header config; `RuledMcpCalls` lets through only calls the rules allowed.
- Gemini CLI: the relay exits 2 on every failure (exit 1 lets the call run); never run the relay with `spawnSync`; settings go in `<home>/.gemini/settings.json`, never `GEMINI_CLI_SYSTEM_SETTINGS_PATH`; a turn fails while the folder holds `.gemini/settings.json`; the context size comes from a private chat record a CLI bump may change.
- Copilot CLI: `mode: "empty"` needs `tools.availableTools`; a token account may list no models (only Auto runs); `tool.execution_start` comes before `onPreToolUse`; `end` must `endDescendants`. Recordings write paths in a place with `/`.
- The used-up state is in memory only, on purpose; timed checks use `Schedule.every`, never a chained `once`; `UsageWindowState` times resets on the platform `Schedule`.
- The chat completions client doesn't use `fetch` (its ~300 s waits are too short). Each test has its own fake server.
- Keep the `-p` fallback's Office tool answers on the binary's input (a separate channel overtook `next`).
- Background events may come between turns: read a session's events while it lives; the Engine keeps none.
- The engine check keeps its own copy of the carry-over (`tools/engine-check/src/session-carry-over.ts`): change both. Re-run the [engine check](../../../../../docs/engine-check.md) on every SDK bump.
- `engineThroughStandIns` is the one mapping for Work and Conversations; change its fallback there alone.
- `PostgresEngineSettings.read` goes through platform `readOnce`; writes through `forgettingReads`.
- Metric attributes never carry ids; the estimate never adds the reported cost.
- Test instances: `EngineSessions.start`/`resume` throw `EngineRefused` and no checks or model lists run.
- Live adapter tests run only with `OFFICE_ENGINE_TESTS=live|record` ([testing](../../../docs/testing.md)); recordings replay in the default run (`CopilotReplay`, `REPLAYING_APP_SERVER`).

## Spec

- [5.4 The engine](../../../../../docs/spec/5.4-the-engine.md), [5.4.1 Engine kinds](../../../../../docs/spec/5.4.1-engine-kinds.md), [5.4.2 OpenAI-compatible API](../../../../../docs/spec/5.4.2-openai-compatible-api-engine.md), [5.4.3 Codex](../../../../../docs/spec/5.4.3-codex-engine.md)
- [5.4.4 Copilot CLI](../../../../../docs/spec/5.4.4-copilot-cli-engine.md), [5.4.5 Engines and cascade](../../../../../docs/spec/5.4.5-engines-and-cascade.md), [5.4.6 Stand-in Engines](../../../../../docs/spec/5.4.6-stand-in-engines-and-usage-windows.md), [5.4.7 Gemini CLI](../../../../../docs/spec/5.4.7-gemini-cli-engine.md)
- [2.9 Sub-agents and Processes](../../../../../docs/spec/2.9-sub-agents-and-processes.md), [6 Permissions](../../../../../docs/spec/6-permissions-and-safety.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

EngineSessions, StandInOptions, EngineRefused, EngineCapability, OfficeToolRegistry, DraftedOfficeCall, RefusedFolders, FolderSource, canonicalJson, fingerprintOf, timeMark, utcWords, withTimeMarksWorded, withTimeMarksWordedInUtc, TimeMarkForm, officeActionTool, SECRET_VALUES_GROUP, withSecretValues, SecretValuesOfCall, officeActionDraft, OfficeActionSubjectSnapshot, OfficeToolRuled, OfficeToolRuling, CommandJudgement, OfficeTool, OfficeToolCall, OfficeToolApplication, OfficeToolAuthority, OfficeToolApproval, OfficeToolApprovalFact, OfficeToolChangedField, OfficeToolDraft, OfficeToolRedactedInput, OfficeToolPicture, OfficeToolResult, OfficeToolPlace, OfficeToolRuledAs, OfficeToolSubject, OfficeToolUser, ToolArea, CORE_AREA, UsageWindowState, UsageWindowReading, UsedUpUsageWindow, UsageWindowSamples, UsageWindowsNow, EngineUsageWindowsNow, EngineWindowsNow, UsageWindowRatios, DayUsageCounted, EngineAdded, EngineDown, EngineRemoved, SkillCalled, UsageWindowReset, UsageWindowsChanged, UsageWindowsRead, UsageWindowUsedUp, EngineModels, StandInEngineSettings, EngineModelLists, usageWindowWords, showsFree, UsageWindowName, EngineSettingsChecks, EngineCascadeSettings, EngineSettingsSave, EngineReferenceMoves, EngineReferences, EngineReferenceLock, movedEngineId, movedEngineOverride, movedStandInList, EngineRemoval, MovedEngineReference, effortsTakenBy, ENGINE_TYPE_NAMES, FIRST_CLAUDE_CODE_ENGINE, hasUsageWindows, offeredModels, Effort, Engine, EngineId, EngineKind, EngineModel, OfficeDefault, engineTypeOffersOf, modelEffortProblems, EngineTypeOffers, ModelAndEffortSetting, engineThroughStandIns, engineToRunOn, standInListProblems, standInListWithout, standInListWithPlaced, EngineStandInChoice, StandInNeeds, DayUsage, ModelDayUsage, ModelPrices, READ_ONLY_GIT_COMMANDS, READ_ONLY_SHELL_RULE, WRITE_RUN_ENVIRONMENT_DEFINITION_TOOL, RUN_PROJECT_COMMAND_TOOL, EngineModule, ENGINE_ADAPTERS, EngineAccountsModule, ScriptedEngine, CarriedSession, ScriptedEngineProcess, readRecording, SessionScript, ScriptedEngineModule, ClaudeCodeAccounts, StandInClaudeCodeAccounts, CodexAccounts, StandInCodexAccounts, CopilotCliAccounts, StandInCopilotCliAccounts, OPENAI_COMPATIBLE_API_CAPABILITIES, CODEX_CAPABILITIES, COPILOT_CLI_CAPABILITIES, GEMINI_CLI_CAPABILITIES, NewSession, NoEngineListed, SessionNotCarried, EngineSession, ApprovalCall, ApprovalHold, HomeAreas, OfficeToolLoading

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: CODEX_CAPABILITIES, COPILOT_CLI_CAPABILITIES, ClaudeCodeAccounts, CodexAccounts, CopilotCliAccounts, DayUsage, EngineAccountsModule, EngineModule, GEMINI_CLI_CAPABILITIES, ModelPrices, OPENAI_COMPATIBLE_API_CAPABILITIES, ScriptedEngine, ScriptedEngineModule, StandInClaudeCodeAccounts, StandInCodexAccounts, StandInCopilotCliAccounts, UsageWindowSamples, UsageWindowState, UsageWindowsNow, readRecording
- `apps/service/src/modules/actions`: EngineModule, OfficeToolRegistry, OfficeToolResult, officeActionDraft, officeActionTool
- `apps/service/src/modules/conversations`: ApprovalCall, ApprovalHold, CORE_AREA, Effort, EngineCapability, EngineId, EngineModel, EngineModels, EngineModule, EngineSession, EngineSessions, HomeAreas, NoEngineListed, OfficeActionSubjectSnapshot, OfficeTool, OfficeToolApproval, OfficeToolApprovalFact, OfficeToolCall, OfficeToolChangedField, OfficeToolDraft, OfficeToolRedactedInput, OfficeToolRegistry, OfficeToolResult, OfficeToolRuled, OfficeToolRuling, OfficeToolSubject, OfficeToolUser, READ_ONLY_SHELL_RULE, UsageWindowName, WRITE_RUN_ENVIRONMENT_DEFINITION_TOOL, canonicalJson, engineThroughStandIns, fingerprintOf, officeActionDraft, officeActionTool, usageWindowWords
- `apps/service/src/modules/devices`: EngineModule, OfficeToolAuthority, OfficeToolCall, OfficeToolRegistry, OfficeToolResult, officeActionDraft, officeActionTool
- `apps/service/src/modules/experiments`: CORE_AREA, FolderSource, OfficeTool, OfficeToolApproval, OfficeToolDraft, OfficeToolRegistry, OfficeToolResult, OfficeToolUser, RefusedFolders, officeActionDraft, officeActionTool, usageWindowWords
- `apps/service/src/modules/files`: CORE_AREA, EngineModule, FolderSource, OfficeActionSubjectSnapshot, OfficeToolCall, OfficeToolPlace, OfficeToolRegistry, OfficeToolResult, OfficeToolUser, RefusedFolders, officeActionDraft, officeActionTool
- `apps/service/src/modules/github`: EngineModule, OfficeToolRegistry, officeActionDraft, officeActionTool
- `apps/service/src/modules/installed-apps`: OfficeToolApplication, OfficeToolApproval, OfficeToolApprovalFact, OfficeToolCall, OfficeToolDraft, OfficeToolRegistry, OfficeToolResult
- `apps/service/src/modules/mcp-servers`: EngineModule, OfficeTool, OfficeToolChangedField, OfficeToolDraft, OfficeToolRegistry, OfficeToolResult, officeActionDraft, officeActionTool, withSecretValues
- `apps/service/src/modules/notifications`: EngineDown, EngineRemoved, OfficeToolRegistry, UsageWindowReset, UsageWindowUsedUp, UsageWindowsChanged, usageWindowWords, withTimeMarksWorded
- `apps/service/src/modules/office-updates`: EngineModule, OfficeToolRegistry, OfficeToolResult, officeActionDraft, officeActionTool
- `apps/service/src/modules/page-bridge`: EngineModule, OfficeToolRegistry, OfficeToolResult
- `apps/service/src/modules/people`: CORE_AREA, ENGINE_TYPE_NAMES, Effort, Engine, EngineCapability, EngineCascadeSettings, EngineId, EngineKind, EngineModel, EngineModelLists, EngineModels, EngineModule, EngineReferenceLock, EngineReferenceMoves, EngineRemoval, EngineSessions, EngineSettingsChecks, EngineSettingsSave, MovedEngineReference, NoEngineListed, OfficeTool, OfficeToolChangedField, OfficeToolDraft, OfficeToolRegistry, OfficeToolResult, canonicalJson, effortsTakenBy, movedEngineId, offeredModels, officeActionDraft, officeActionTool, standInListWithout
- `apps/service/src/modules/pipelines`: CORE_AREA, Effort, EngineCapability, EngineModel, EngineModels, EngineModule, EngineSessions, ModelPrices, NoEngineListed, OfficeActionSubjectSnapshot, OfficeToolCall, OfficeToolChangedField, OfficeToolRegistry, OfficeToolResult, OfficeToolUser, READ_ONLY_GIT_COMMANDS, RUN_PROJECT_COMMAND_TOOL, UsageWindowName, WRITE_RUN_ENVIRONMENT_DEFINITION_TOOL, officeActionDraft, officeActionTool, timeMark, usageWindowWords, utcWords, withTimeMarksWordedInUtc
- `apps/service/src/modules/projects`: CORE_AREA, ENGINE_TYPE_NAMES, Effort, Engine, EngineId, EngineKind, EngineModels, EngineModule, EngineReferenceLock, EngineReferenceMoves, EngineRemoval, EngineTypeOffers, MovedEngineReference, OfficeTool, OfficeToolRegistry, OfficeToolResult, OfficeToolUser, RefusedFolders, engineTypeOffersOf, modelEffortProblems, movedStandInList, officeActionDraft, officeActionTool, standInListProblems, standInListWithPlaced, standInListWithout, withSecretValues
- `apps/service/src/modules/routines`: CORE_AREA, OfficeTool, OfficeToolDraft, OfficeToolRegistry, OfficeToolResult, OfficeToolUser, officeActionDraft, officeActionTool
- `apps/service/src/modules/run-environments`: EngineModule, OfficeActionSubjectSnapshot, OfficeToolRegistry, OfficeToolResult, officeActionDraft, officeActionTool
- `apps/service/src/modules/shelf-tools`: OfficeToolRegistry, OfficeToolResult, officeActionTool
- `apps/service/src/modules/skills`: EngineModule, OfficeToolChangedField, OfficeToolDraft, OfficeToolRegistry, OfficeToolResult, OfficeToolUser, SkillCalled, officeActionDraft, officeActionTool
- `apps/service/src/modules/telemetry`: OfficeToolDraft, OfficeToolRegistry, OfficeToolResult, officeActionDraft, officeActionTool
- `apps/service/src/modules/test-instances`: EngineModule, OfficeToolRegistry, OfficeToolResult, officeActionDraft, officeActionTool
- `apps/service/src/modules/work`: CORE_AREA, DayUsageCounted, Effort, Engine, EngineAdded, EngineCapability, EngineId, EngineKind, EngineModel, EngineModels, EngineModule, EngineReferenceLock, EngineReferenceMoves, EngineRemoval, EngineRemoved, EngineSessions, EngineSettingsChecks, MovedEngineReference, OfficeActionSubjectSnapshot, OfficeTool, OfficeToolRegistry, OfficeToolResult, OfficeToolSubject, READ_ONLY_SHELL_RULE, RUN_PROJECT_COMMAND_TOOL, StandInEngineSettings, UsageWindowReset, UsageWindowUsedUp, UsageWindowsNow, UsageWindowsRead, WRITE_RUN_ENVIRONMENT_DEFINITION_TOOL, engineThroughStandIns, engineToRunOn, engineTypeOffersOf, hasUsageWindows, modelEffortProblems, movedEngineId, movedEngineOverride, offeredModels, officeActionDraft, officeActionTool, timeMark, usageWindowWords, withTimeMarksWordedInUtc

## Domain events

- `domain/engine-events.ts`: UsageWindowsChanged, UsageWindowUsedUp, UsageWindowReset, UsageWindowsRead, DayUsageCounted, EngineAdded, EngineRemoved, EngineAccountChanged, EngineModelsListed, WindowStartSettingsChanged, WindowStartRecorded, SkillCalled, EngineDown

## HTTP routes (under `/api`)

- `GET /settings/engines/:engineId/account`: EngineAccountsController.account
- `POST /settings/engines/:engineId/sign-in`: EngineAccountsController.signIn
- `POST /settings/engines/:engineId/sign-in/code`: EngineAccountsController.enterCode
- `PUT /settings/engines/:engineId/token`: EngineAccountsController.setPastedToken
- `PUT /settings/engines/:engineId/api-key`: EngineAccountsController.setApiKey
- `DELETE /settings/engines/:engineId/sign-in`: EngineAccountsController.signOut
- `GET /settings/engines`: EngineSettingsController.read
- `GET /settings/engines/:engineId/removal`: EngineSettingsController.removalPreview

## Tables

- `adapters/postgres/day-usage.schema.ts`: engine_day_usage
- `adapters/postgres/engine-settings.schema.ts`: engines, engine_settings, model_prices
- `adapters/postgres/model-lists.schema.ts`: engine_model_lists
- `adapters/postgres/usage-window-samples.schema.ts`: usage_window_samples
- `adapters/postgres/window-starts.schema.ts`: engine_window_starts

## Files

[FILES.md](FILES.md) lists every file with what it exports.
