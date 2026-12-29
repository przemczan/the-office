import {
  OPERATE_THE_PAGE_TOOL_NAMES,
  READ_THE_PAGE_TOOL_NAMES,
} from "./read-the-page-tool-names.js";
import {
  CARETAKER,
  isAuthorityGroup,
  type Authority,
  type AuthorityGroup,
  type AuthorityInEffect,
} from "../../people/index.domain.js";
import { ANDROID_EMULATOR_TOOL_GROUPS } from "./android-emulator-tool-names.js";
import {
  COPY_TO_WORKTREE_TOOL,
  FILES_SPACE_TOOL_GROUPS,
  LIST_FILES_SPACES_TOOL,
  READ_FILES_TOOL_NAMES,
  SAVE_TO_FILES_SPACE_TOOL,
} from "./files-space-tool-names.js";
import {
  INSTALLED_APP_TOOL_GROUPS,
  RUN_COMMAND_ON_SERVER_TOOL,
} from "./installed-app-tool-names.js";
import { offeredTools } from "./office-tool-ruling.js";

/**
 * The Authority group of each hand-written Office tool that follows one (spec 6 › Tool areas): the
 * tools no Office action declares (`officeAction()`), whose catalog home is here, the one place that
 * says it. A session is offered the tool unless its person's setting for the group is Never; the
 * tools that draft their own Proposal, or run their own checks, are not ruled any further, so
 * offered-ness is all the Authority decides for them. A tool in no row is Core: always offered where
 * its home offers it (the reading tools, `consult`, `open_decision`, `answer_decision`).
 */
export const HAND_WRITTEN_TOOL_GROUPS: Readonly<Record<string, AuthorityGroup>> = {
  create_task: "taskRecords",
  create_initiative: "initiativeRecords",
  capture_idea: "captureIdea",
  propose_project: "projectSettings",
  run_environment_check: "runInstalls",
  run_workstation_command: "workstationCommands",
  post_link_card: "postLinkCard",
  show_office_status: "showOfficeStatus",
  ...Object.fromEntries(READ_THE_PAGE_TOOL_NAMES.map((tool) => [tool, "readThePage"])),
  ...Object.fromEntries(OPERATE_THE_PAGE_TOOL_NAMES.map((tool) => [tool, "operateThePage"])),
  ...Object.fromEntries(READ_FILES_TOOL_NAMES.map((tool) => [tool, "readFiles"])),
  [COPY_TO_WORKTREE_TOOL]: "readFiles",
  [SAVE_TO_FILES_SPACE_TOOL]: "writeFiles",
};

/**
 * The Core tools a group still leaves out (spec 2.5 › The Brief, 6 › Tool areas): `list_files_spaces`
 * reads in Core, ruled by nothing, but a person whose Read files is Never has no Files space to
 * reach, so it is neither offered nor named.
 */
export const CORE_TOOLS_LEFT_OUT_BY_GROUP: Readonly<Record<string, AuthorityGroup>> = {
  [LIST_FILES_SPACES_TOOL]: "readFiles",
};

/** The group of `tool` when it is a hand-written tool that follows one. */
export function handWrittenGroupOf(tool: string): AuthorityGroup | undefined {
  return HAND_WRITTEN_TOOL_GROUPS[tool];
}

/**
 * The Office tools the Caretaker isn't offered while their row is at its default (spec 2.2 ›
 * Caretaker), as its usual job doesn't use them: it hires and changes Roles, but lets nobody go and
 * hires nobody back; it onboards no Project and creates no Initiative, though it changes and runs
 * those the user has. A row the user sets offers them. Applied by the offering, in one place, since
 * the groups are shared with people who do.
 */
export const CARETAKER_LEFT_OUT_AT_DEFAULT: ReadonlySet<string> = new Set([
  "let_go_role",
  "hire_back_role",
  "propose_project",
  "create_initiative",
]);

/**
 * The only tools of five groups the Caretaker is offered while their row is at its default (spec
 * 2.2 › Caretaker): a new skill, a Pipeline's or Stage template's new flow or Stage, a Project
 * Pipeline's copy or change, a Prompt template's text or reset, and the Office-wide limit, size
 * threshold, Office instructions or a duty holder. A row the user sets offers its whole group.
 * Applied by the offering, in one place, like `CARETAKER_LEFT_OUT_AT_DEFAULT`.
 */
export const CARETAKER_ONLY_AT_DEFAULT: Readonly<
  Partial<Record<AuthorityGroup, ReadonlySet<string>>>
> = {
  skills: new Set(["write_skill"]),
  pipelinesAndStageTemplates: new Set([
    "add_library_pipeline",
    "change_library_pipeline",
    "add_stage_template",
    "change_stage_template",
  ]),
  projectSettings: new Set(["create_project_pipeline", "change_project_pipeline"]),
  promptTemplates: new Set(["save_prompt_template", "reset_prompt_template"]),
  officeSettings: new Set([
    "set_office_wide_limit",
    "set_size_threshold",
    "set_office_instructions",
    "set_duty_holder",
  ]),
};

/**
 * `names` without the tools the Caretaker's rows leave out at their default
 * (`CARETAKER_LEFT_OUT_AT_DEFAULT`, `CARETAKER_ONLY_AT_DEFAULT`): `groupOf` says each tool's group,
 * and a group in `setRows`, the rows the card sets, is offered whole.
 */
function withoutLeftOutAtDefault(
  names: readonly string[],
  groupOf: ReadonlyMap<string, AuthorityGroup>,
  setRows: Authority,
): string[] {
  return names.filter((name) => {
    const group = groupOf.get(name);
    if (group !== undefined && setRows[group] !== undefined) return true;
    if (CARETAKER_LEFT_OUT_AT_DEFAULT.has(name)) return false;
    const only = group === undefined ? undefined : CARETAKER_ONLY_AT_DEFAULT[group];
    return only === undefined || only.has(name);
  });
}

/** An Office action's tool as the registry lists it: its name and the Authority groups that rule it. */
export interface ActionTool {
  readonly name: string;
  readonly group: string;
  readonly onOwnWork?: string;
  /** The groups that may rule a call in place of `group`, by the record it acts on. */
  readonly alsoRuledBy?: readonly string[];
  /** Whether only a Stage's own list offers it. */
  readonly stageOnly?: true;
}

/** The Thread the tools are offered in, and the rows its person's card sets. */
export interface OfferedIn {
  readonly stageThread: boolean;
  readonly consultation: boolean;
  readonly setRows: Authority;
}

/**
 * The Office tools a person's session is offered (spec 6 › Tool areas): its home's, and for a
 * Thread the user talks in every Office action's tool beside them but those only a Stage has, all
 * but those their Authority leaves Never, whether an Office action's tool or a hand-written one (`HAND_WRITTEN_TOOL_GROUPS`),
 * and for the Caretaker without those its rows leave out at their default
 * (`withoutLeftOutAtDefault`; `setRows` are the rows the card sets). A Stage's fixed list
 * (`stageThread`) is narrowed the same way, never widened (spec 2.3.1). A `consultation` has the
 * tools of its Consultant but `run_command_on_server` and those that make or change a tool on the
 * Tool shelf.
 */
export function offeredToPerson(
  roleKey: string,
  authority: AuthorityInEffect,
  homeTools: readonly string[],
  actionTools: readonly ActionTool[],
  { stageThread, consultation, setRows }: OfferedIn,
): string[] {
  const groupOf = new Map(
    actionTools.flatMap(({ name, group }) =>
      isAuthorityGroup(group) ? [[name, group] as const] : [],
    ),
  );
  // The hand-written tools' groups, which no Office action declares.
  for (const name of homeTools) {
    const group = handWrittenGroupOf(name);
    if (group !== undefined && !groupOf.has(name)) groupOf.set(name, group);
    const leftOutBy = CORE_TOOLS_LEFT_OUT_BY_GROUP[name];
    if (leftOutBy !== undefined && !groupOf.has(name)) groupOf.set(name, leftOutBy);
  }
  const everywhere = actionTools.filter(({ stageOnly }) => !stageOnly).map(({ name }) => name);
  const named = stageThread
    ? [...homeTools]
    : [...new Set([...homeTools, ...everywhere])].filter(
        (name) => !consultation || !isLeftOutOfConsultations(name, groupOf.get(name)),
      );
  // A tool with a row of its own on own work, or ruled by the record a call acts on, is offered
  // while one of those rows isn't Never.
  const otherGroupsOf = new Map(
    actionTools.map(({ name, onOwnWork, alsoRuledBy }) => [
      name,
      [...(onOwnWork === undefined ? [] : [onOwnWork]), ...(alsoRuledBy ?? [])].filter(
        isAuthorityGroup,
      ),
    ]),
  );
  const offered = offeredTools(named, groupOf, authority, otherGroupsOf);
  return roleKey === CARETAKER ? withoutLeftOutAtDefault(offered, groupOf, setRows) : offered;
}

/** The groups that make, change, switch off, remove or give access to a tool on the Tool shelf (spec 2.19). */
const CHANGES_THE_TOOL_SHELF: ReadonlySet<AuthorityGroup> = new Set([
  "makeAndChangeTools",
  "switchOffAndRemoveTools",
  "giveToolsAccess",
]);

function isLeftOutOfConsultations(name: string, group: AuthorityGroup | undefined): boolean {
  return (
    name === RUN_COMMAND_ON_SERVER_TOOL ||
    (group !== undefined && CHANGES_THE_TOOL_SHELF.has(group))
  );
}

/** The groups of the tools of other modules an Agent Stage's list is narrowed by. */
const NARROWED_STAGE_TOOL_GROUPS: ReadonlyMap<string, AuthorityGroup> = new Map(
  Object.entries({
    ...FILES_SPACE_TOOL_GROUPS,
    ...INSTALLED_APP_TOOL_GROUPS,
    ...ANDROID_EMULATOR_TOOL_GROUPS,
  }),
);

/**
 * An Agent Stage's list with its Files space, Installed app and Android emulator tools narrowed by
 * `authority`: each at Never left out (spec 2.3.1 › An Agent Stage's Office tools); its other tools
 * as they are.
 */
export function narrowedStageTools(
  tools: readonly string[],
  authority: AuthorityInEffect,
): string[] {
  const groupOf = NARROWED_STAGE_TOOL_GROUPS;
  const offered = new Set(
    offeredTools(
      tools.filter((name) => groupOf.has(name)),
      groupOf,
      authority,
    ),
  );
  return tools.filter((name) => !groupOf.has(name) || offered.has(name));
}
