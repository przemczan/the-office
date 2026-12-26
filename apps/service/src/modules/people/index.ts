export {
  RoleCards,
  sessionRole,
  type Consultant,
  type HiredPerson,
  type SessionRole,
} from "./application/role-cards.js";
export { RoleService } from "./application/role-service.js";
export { PersonRecords } from "./application/person-records.js";
export { Duties, type DutyChange, type DutyWithHolder } from "./application/duties.js";
export { DutyRefused } from "./domain/duty-refused.js";
export { OfficeSetup } from "./application/office-setup.js";
export { hiredKeyOf, type SetUpDuty, type SetUpHire } from "./domain/office-setup.js";
export { dutiesSuitedTo } from "./domain/presets.js";
export {
  DutyChangeChecks,
  type DutyChangeCheck,
  type DutyHolderSave,
} from "./application/duty-change-checks.js";
export { DUTIES, dutyFor, type DutyHolding, type DutyKey } from "./domain/duties.js";
export {
  ALWAYS_THE_USERS,
  AUTO_MODE_FALLBACK_DUTY,
  CRITICAL_CATEGORIES,
  DECISION_TOPICS,
  OTHER_TOPIC,
  PASSED_OVER_AS_ASKER,
  PASSED_OVER_AS_WORKER,
  PASSED_OVER_AS_NOT_A_CONSULTANT,
  alwaysTheUsersList,
  autoModeAnswerer,
  criticalCategoriesList,
  criticalCategoryFor,
  decisionTopicFor,
  decisionTopicsList,
  isCriticalCategory,
  isDecisionTopic,
  type AutoModeAnswer,
  type AutoModeAnswerers,
  type CriticalCategoryKey,
  type DecisionTopicKey,
  type ExcludedAnswerer,
  type PassedOverAnswerer,
} from "./domain/auto-mode-answerers.js";
export { DutyHolderChanged } from "./domain/duty-events.js";
export {
  EngineCascade,
  type EngineAtPlace,
  type EngineCascadeLocation,
  type EngineCascadeWork,
} from "./application/engine-cascade.js";
export {
  KnownWorkLevels,
  type TaskOnWorkLevels,
  type WorkLevelsOf,
} from "./ports/known-work-levels.js";
export {
  PipelineRoleCapabilityChecks,
  type NewlyNamedRoles,
} from "./application/pipeline-role-capability-checks.js";
export {
  PipelineRoleSources,
  type PipelineRoleSource,
  type TaskRoleSource,
} from "./application/pipeline-role-sources.js";
export type { PipelineRolesNamed } from "./domain/pipeline-roles-named.js";
export type {
  EngineCascadeLevel,
  EngineInCascade,
  WorkCascadeLevel,
  ProjectCascadeLevels,
  ProjectStandIns,
  StandInsApplying,
  WorkCascadeLevels,
} from "./domain/engine-cascade.js";
export { MemoryService } from "./application/memory-service.js";
export { AvatarSources } from "./application/avatar-sources.js";
export { SessionPeople } from "./application/session-people.js";
export type { AvatarSource } from "./ports/avatar-source.js";
export type { SessionPeopleSource } from "./ports/session-people-source.js";
export { MemoryTaskTitles, type MemoryTaskTitleSource } from "./application/memory-task-titles.js";
export { RoleCardChanged, RoleHired, RoleHiredBack, RoleLetGo } from "./domain/role-events.js";
export {
  ASK_ME,
  hardSwitchInEffect,
  HARD_SWITCH_LABELS,
  type HardSwitches,
  type HardSwitchKey,
  type HardSwitchValue,
} from "./domain/hard-switches.js";
export {
  authorityInEffect,
  authorityRow,
  authorityWithHardSwitches,
  hardSwitchesOf,
  heldToCap,
  sidesOf,
  type Authority,
  isAuthorityGroup,
  type AuthorityGroup,
  type AuthorityInEffect,
  type AuthoritySetting,
  type AuthorityValue,
} from "./domain/authority.js";
export { CARETAKER } from "./domain/known-roles.js";
export {
  mcpToolSettingsFor,
  narrowedMcpToolSetting,
  type McpToolSettings,
} from "./domain/mcp-tool-settings.js";
export {
  narrowedPermissionProfile,
  permissionNarrowingProblems,
  type PermissionNarrowing,
} from "./domain/permission-profile.js";
export {
  cardWithAuthority,
  type EngineTypeSetting,
  type IncomingRoleCard,
  type PersonEngineSettings,
  type RoleCard,
} from "./domain/role-card.js";
export { RoleNotFound } from "./domain/role-not-found.js";
export { RoleRefused } from "./domain/role-refused.js";
export { PeopleModule } from "./people.module.js";
export { EngineCascadeModule } from "./engine-cascade.module.js";
