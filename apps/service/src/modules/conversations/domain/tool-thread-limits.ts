import {
  COPY_TO_WORKTREE_TOOL,
  FILES_SPACE_TOOL_GROUPS,
  SAVE_TO_FILES_SPACE_TOOL,
} from "./files-space-tool-names.js";
import { RUN_COMMAND_ON_SERVER_TOOL } from "./installed-app-tool-names.js";
import {
  ANSWER_CONSULTATION_TOOL,
  CONSULT_TOOL,
  CORE_READING_OFFICE_TOOLS,
  CREATE_INITIATIVE_TOOL,
  OPEN_DECISION_TOOL,
  PERSON_READING_OFFICE_TOOLS,
  RUN_ENVIRONMENT_CHECK_TOOL,
  RUN_WORKSTATION_COMMAND_TOOL,
} from "./session-instructions.js";

/** The tools whose line may do anything, so The Office can't see into them. */
const COMMAND_TOOLS = [RUN_WORKSTATION_COMMAND_TOOL, RUN_COMMAND_ON_SERVER_TOOL] as const;

/**
 * The tools the user is asked about for each call in a Thread a tool started, whatever the card says
 * (spec 2.19.1 › Off limits to every tool): the commands, and an Experiment's start, as its tries
 * don't count toward the tool's day.
 */
const ALWAYS_ASKED: ReadonlySet<string> = new Set([...COMMAND_TOOLS, "start_experiment"]);

const START_TASK_TOOL = "start_task";

/** What `start_task` takes to answer what Start asks: Overlaps, usage caps and limits. */
const ANSWERS_TO_START = ["onOverlap", "onUsageCaps", "onLimits"] as const;

const CREATE_TASK_TOOL = "create_task";

/** What `create_task` takes of a Plan and a Definition of Done, which are the user's to agree to. */
const PLANNED_PARTS = ["plan", "filesToChange", "definitionOfDone"] as const;

/** The tools that start new work, which waits for the next day once the tool used its tokens. */
const STARTING_TOOLS: ReadonlySet<string> = new Set([START_TASK_TOOL, "start_ready_tasks"]);

/**
 * The hand-written Office tools that work in a Thread a tool started. An Office action says so
 * itself (`offLimitsToTools`); any other tool not here is refused, so a new one can't be forgotten.
 */
const HAND_WRITTEN_TOOLS_ALLOWED: ReadonlySet<string> = new Set([
  ...PERSON_READING_OFFICE_TOOLS,
  ...CORE_READING_OFFICE_TOOLS,
  ...COMMAND_TOOLS,
  "capture_idea",
  CREATE_TASK_TOOL,
  "attach_file",
  CREATE_INITIATIVE_TOOL,
  RUN_ENVIRONMENT_CHECK_TOOL,
  OPEN_DECISION_TOOL,
  CONSULT_TOOL,
  ANSWER_CONSULTATION_TOOL,
  ...Object.keys(FILES_SPACE_TOOL_GROUPS),
  COPY_TO_WORKTREE_TOOL,
  SAVE_TO_FILES_SPACE_TOOL,
  "list_installed_apps",
  "read_installed_app",
  "read_installed_app_status",
  "read_installed_app_logs",
  "restart_installed_app",
  "back_up_installed_app",
  "update_installed_app",
]);

/** Whether a person may use the Office tool in a Thread a tool started, as far as their card lets them. */
export function isAllowedInToolThread(
  name: string,
  authority: { readonly offLimitsToTools?: boolean } | undefined,
): boolean {
  const offLimits = authority?.offLimitsToTools;
  return offLimits === undefined ? HAND_WRITTEN_TOOLS_ALLOWED.has(name) : !offLimits;
}

/** Whether each call of the tool waits on the user in a Thread a tool started, even at Allowed. */
export function isAlwaysAskedInToolThread(name: string): boolean {
  return ALWAYS_ASKED.has(name);
}

/**
 * What a call of a tool that works there does that is off limits all the same, as the user reads
 * it: a Start that answers what Start asks, queueing behind an Overlap included, or a new Task with a
 * Plan, as changing a Plan is.
 */
export function offLimitsInCall(name: string, input: unknown): string | undefined {
  const given = input as Readonly<Record<string, unknown>>;
  const gives = (parts: readonly string[]) => parts.some((part) => given[part] !== undefined);
  if (name === START_TASK_TOOL && gives(ANSWERS_TO_START)) {
    return "Start a Task with an answer to what Start asks";
  }
  if (name === CREATE_TASK_TOOL && gives(PLANNED_PARTS)) {
    return "Create a Task with a Plan or a Definition of Done";
  }
  return undefined;
}

/** Whether the tool starts Tasks, which count toward the day of the tool that started the Thread. */
export function startsTasks(name: string): boolean {
  return STARTING_TOOLS.has(name);
}

/** What a refused call answers; `what` is the action as the user reads it. */
export function offLimitsToToolsWords(what: string): string {
  return `Not allowed in a Thread a tool started: ${what}. The user can ask for it in a Thread of their own.`;
}
