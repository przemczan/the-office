/**
 * The domain entry of the module: the pure values and rules of its domain other modules' domain
 * layers use. It re-exports only its own `domain/`, so importing it loads no Nest module, no port
 * and no adapter (apps/service/docs/module-template.md). Everything here is in `index.ts` too.
 */
export {
  authorityWithHardSwitches,
  heldToCap,
  isAuthorityGroup,
  type Authority,
  type AuthorityGroup,
  type AuthorityInEffect,
  type AuthoritySetting,
  type AuthorityValue,
} from "./domain/authority.js";
export { DUTIES, dutyFor, type DutyKey } from "./domain/duties.js";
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
export { ASK_ME, type HardSwitches, type HardSwitchValue } from "./domain/hard-switches.js";
export { CARETAKER } from "./domain/known-roles.js";
export type { SetUpDuty, SetUpHire } from "./domain/office-setup.js";
export type { RoleCard } from "./domain/role-card.js";
