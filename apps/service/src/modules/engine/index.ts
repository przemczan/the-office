export { EngineSessions, type StandInOptions } from "./application/engine-sessions.js";
export { EngineRefused } from "./domain/engine-refused.js";
export type { EngineCapability } from "./ports/agent-engine.js";
export { OfficeToolRegistry, type DraftedOfficeCall } from "./application/office-tool-registry.js";
export { FilesSpaceRoots, type FilesSpaceRootSource } from "./application/files-space-roots.js";
export { canonicalJson, fingerprintOf } from "./domain/canonical-json.js";
export {
  timeMark,
  utcWords,
  withTimeMarksWorded,
  withTimeMarksWordedInUtc,
  type TimeMarkForm,
} from "./domain/time-marks.js";
export { officeActionTool } from "./adapters/office-tools/office-action-tool.js";
export {
  SECRET_VALUES_GROUP,
  withSecretValues,
  type SecretValuesOfCall,
} from "./adapters/office-tools/secret-values-tool.js";
export {
  officeActionDraft,
  type OfficeActionSubjectSnapshot,
} from "./adapters/office-tools/office-action-draft.js";
export type { OfficeToolRuled, OfficeToolRuling } from "./ports/office-tool-ruling.js";
export type {
  CommandJudgement,
  OfficeTool,
  OfficeToolCall,
  OfficeToolApplication,
  OfficeToolAuthority,
  OfficeToolApproval,
  OfficeToolApprovalFact,
  OfficeToolChangedField,
  OfficeToolDraft,
  OfficeToolRedactedInput,
  OfficeToolPicture,
  OfficeToolResult,
  OfficeToolPlace,
  OfficeToolRuledAs,
  OfficeToolSubject,
  OfficeToolUser,
  ToolArea,
} from "./ports/office-tool.js";
export { CORE_AREA } from "./ports/office-tool.js";
export {
  UsageWindowState,
  type UsageWindowReading,
  type UsedUpUsageWindow,
} from "./application/usage-window-state.js";
export { UsageWindowSamples } from "./application/usage-window-samples.js";
export {
  UsageWindowsNow,
  type EngineUsageWindowsNow,
  type EngineWindowsNow,
} from "./application/usage-windows-now.js";
export type { UsageWindowRatios } from "./domain/usage-window-samples.js";
export {
  DayUsageCounted,
  EngineAdded,
  EngineDown,
  EngineRemoved,
  SkillCalled,
  UsageWindowReset,
  UsageWindowsChanged,
  UsageWindowsRead,
  UsageWindowUsedUp,
} from "./domain/engine-events.js";
export { EngineModels, type StandInEngineSettings } from "./application/engine-models.js";
export { EngineModelLists } from "./application/engine-model-lists.js";
export { usageWindowWords } from "./domain/usage-window-words.js";
export { showsFree } from "./domain/usage-windows.js";
export type { UsageWindowName } from "./ports/session-events.js";
export {
  EngineSettingsChecks,
  type EngineCascadeSettings,
  type EngineSettingsSave,
} from "./application/engine-settings-checks.js";
export {
  EngineReferenceMoves,
  type EngineReferences,
} from "./application/engine-reference-moves.js";
export { EngineReferenceLock } from "./application/engine-reference-lock.js";
export {
  movedEngineId,
  movedEngineOverride,
  movedStandInList,
  type EngineRemoval,
  type MovedEngineReference,
} from "./domain/engine-removal.js";
export {
  effortsTakenBy,
  ENGINE_TYPE_NAMES,
  FIRST_CLAUDE_CODE_ENGINE,
  hasUsageWindows,
  offeredModels,
  type Effort,
  type Engine,
  type EngineId,
  type EngineKind,
  type EngineModel,
  type OfficeDefault,
} from "./domain/engines.js";
export {
  engineTypeOffersOf,
  modelEffortProblems,
  type EngineTypeOffers,
  type ModelAndEffortSetting,
} from "./domain/engine-type-offers.js";
export {
  engineThroughStandIns,
  engineToRunOn,
  standInListProblems,
  standInListWithout,
  standInListWithPlaced,
  type EngineStandInChoice,
  type StandInNeeds,
} from "./domain/stand-in-engines.js";
export { DayUsage } from "./application/day-usage.js";
export type { ModelDayUsage } from "./ports/day-usage-repository.js";
export { ModelPrices } from "./application/model-prices.js";
export { READ_ONLY_GIT_COMMANDS } from "./domain/git-commands.js";
export {
  READ_ONLY_SHELL_RULE,
  WRITE_RUN_ENVIRONMENT_DEFINITION_TOOL,
} from "./domain/office-rules.js";
export { RUN_PROJECT_COMMAND_TOOL } from "./domain/container-runtime-commands.js";
// ENGINE_ADAPTERS: so the test application puts a stand-in in place of each adapter it binds.
export { EngineModule, ENGINE_ADAPTERS } from "./engine.module.js";
export { EngineAccountsModule } from "./engine-accounts.module.js";
// For other modules' tests: sessions replay scripts, with no model calls.
export {
  ScriptedEngine,
  type CarriedSession,
  type ScriptedEngineProcess,
} from "./adapters/scripted/scripted-engine.js";
export { readRecording, type SessionScript } from "./adapters/scripted/session-script.js";
export { ScriptedEngineModule } from "./scripted-engine.module.js";
// So no end-to-end test runs a binary's login.
export { ClaudeCodeAccounts } from "./ports/claude-code-accounts.js";
export { StandInClaudeCodeAccounts } from "./adapters/scripted/stand-in-claude-code-accounts.js";
export { CodexAccounts } from "./ports/codex-accounts.js";
export { StandInCodexAccounts } from "./adapters/scripted/stand-in-codex-accounts.js";
export { CopilotCliAccounts } from "./ports/copilot-cli-accounts.js";
export { StandInCopilotCliAccounts } from "./adapters/scripted/stand-in-copilot-cli-accounts.js";
// So a stand-in for these engines declares what it can't do, as the Role card names it.
export { OPENAI_COMPATIBLE_API_CAPABILITIES } from "./adapters/openai-compatible-api/openai-compatible-api-engine.js";
export { CODEX_CAPABILITIES } from "./adapters/codex/codex-engine.js";
export { COPILOT_CLI_CAPABILITIES } from "./adapters/copilot-cli/copilot-cli-engine.js";
export { GEMINI_CLI_CAPABILITIES } from "./adapters/gemini-cli/gemini-cli-capabilities.js";
export type { NewSession } from "./ports/agent-engine.js";
export { NoEngineListed, SessionNotCarried } from "./ports/agent-engine.js";
export type { EngineSession } from "./ports/engine-session.js";
export type { ApprovalCall, ApprovalHold } from "./ports/session-options.js";
export type { HomeAreas } from "./application/office-tool-split.js";
export type { OfficeToolLoading } from "./ports/agent-engine.js";
