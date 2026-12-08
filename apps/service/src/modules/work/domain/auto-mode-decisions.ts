import {
  alwaysTheUsersList,
  criticalCategoriesList,
  decisionTopicsList,
  dutyFor,
} from "../../people/index.domain.js";

/**
 * Who answers a planning Thread's Decision in Auto mode, as its Brief lists them (spec §2.1.5):
 * the topics with their duties, the critical categories and what always reaches the user, from
 * People's one definition.
 */
export function autoModeDecisionValues(): {
  readonly topics: string;
  readonly criticalCategories: string;
  readonly alwaysTheUsers: string;
} {
  return {
    topics: decisionTopicsList((duty) => dutyFor(duty).label),
    criticalCategories: criticalCategoriesList(),
    alwaysTheUsers: alwaysTheUsersList(),
  };
}
