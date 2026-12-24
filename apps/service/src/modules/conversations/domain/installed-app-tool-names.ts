import type { AuthorityGroup } from "../../people/index.domain.js";

/**
 * The Installed apps' Office tools (spec 2.18 › Office tools), by name. Installed apps registers
 * them; Conversations only names them, so it never imports Installed apps.
 */

/** The tool that lists the Installed apps, offered while the person's Look at apps isn't Never. */
export const LIST_INSTALLED_APPS_TOOL = "list_installed_apps";

/**
 * The Authority group of each Installed app tool an Agent Stage's list holds (spec 6 › Installed
 * apps by Agents), so the list is narrowed by them even before Installed apps registers its tools.
 */
export const INSTALLED_APP_TOOL_GROUPS: Readonly<Record<string, AuthorityGroup>> = {
  [LIST_INSTALLED_APPS_TOOL]: "lookAtApps",
  read_installed_app: "lookAtApps",
  read_installed_app_status: "lookAtApps",
  read_installed_app_logs: "lookAtApps",
  restart_installed_app: "operateApps",
  back_up_installed_app: "operateApps",
  update_installed_app: "operateApps",
  propose_installed_app_notes: "proposeCommandsAndNotes",
};

/**
 * The Installed app tools an Agent Stage's list holds (spec 2.3.1 › An Agent Stage's Office tools),
 * each offered only where its person's Authority isn't Never. `propose_installed_app_commands` isn't
 * one, as it works only in the chat the user opened for the app, nor is `run_command_on_server`: any
 * command runs only from a Thread the user talks in.
 */
export const INSTALLED_APP_STAGE_TOOLS: readonly string[] = Object.keys(INSTALLED_APP_TOOL_GROUPS);

/** Any command on a Server: only from a Thread the user talks in, so never in a Consultation. */
export const RUN_COMMAND_ON_SERVER_TOOL = "run_command_on_server";
