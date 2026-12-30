import type { Check } from "../../check.ts";
import { allowlistSuffixCheck } from "./allowlist-suffix.ts";
import { briefBeforeCommandCheck } from "./brief-before-command.ts";
import { denyRuleCheck } from "./deny-rule.ts";
import { frontmatterYamlCheck } from "./frontmatter-yaml.ts";
import { overridesLibraryCheck } from "./overrides-library.ts";
import { overridesOffCheck } from "./overrides-off.ts";
import { pluginDetectionCheck } from "./plugin-detection.ts";
import { projectNamesCheck } from "./project-names.ts";
import { resumeCheck } from "./resume.ts";
import { shellExecutionCheck } from "./shell-execution.ts";
import { skillCommandCheck } from "./skill-command.ts";
import { startBeforeBriefCheck } from "./start-before-brief.ts";
import { startCheck } from "./start-check.ts";
import { userScopeCheck } from "./user-scope.ts";

/** The skills mechanism of spec §5.6; the questions come from the research's "Could not confirm" list. */
export const skillsChecks: readonly Check[] = [
  startCheck,
  startBeforeBriefCheck,
  allowlistSuffixCheck,
  pluginDetectionCheck,
  overridesOffCheck,
  overridesLibraryCheck,
  projectNamesCheck,
  userScopeCheck,
  resumeCheck,
  denyRuleCheck,
  shellExecutionCheck,
  frontmatterYamlCheck,
  skillCommandCheck,
  briefBeforeCommandCheck,
];
