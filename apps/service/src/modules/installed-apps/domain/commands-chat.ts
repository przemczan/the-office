import { textForAgents } from "./agents-text.js";
import { MARK_LABELS, type InstalledApp } from "./installed-app.js";
import { commandWords, OPERATION_LABELS, OPERATIONS } from "./operations.js";
import type { Server } from "./server.js";

export const PROPOSE_COMMANDS_TOOL = "propose_installed_app_commands";

/** As long as a Thread's title may be (Conversations' `TITLE_LENGTH`). */
const CHAT_TITLE_LENGTH = 80;

export function commandsChatTitle(appName: string): string {
  const title = `Propose commands: ${appName}`;
  return title.length <= CHAT_TITLE_LENGTH ? title : `${title.slice(0, CHAT_TITLE_LENGTH - 1)}…`;
}

/**
 * The message the user reviews and sends to ask for an app's commands (spec §2.18, "Setting
 * commands"). It goes to an Agent, so it names the Server and nothing else of it.
 */
export function commandsChatDraft(app: InstalledApp, server: Server, projectName: string): string {
  const commands = OPERATIONS.map((operation) => {
    const command = app.commands[operation];
    return `- ${OPERATION_LABELS[operation]}: ${command ? textForAgents(commandWords(command), app, server) : "no command yet"}`;
  });
  return `Propose the commands of the Installed app ${app.name} (id ${app.id}): the Project ${projectName} (id ${app.projectId}) on the Server ${server.name}, ${MARK_LABELS[app.mark]}.

Its commands now:
${commands.join("\n")}

Read the Project's docs and scripts for how it is installed, looked at, restarted, backed up and updated, then propose the commands with ${PROPOSE_COMMANDS_TOOL}, each with the file it came from. If the docs give several ways to install it, ask me which one this Server has.

Status should print the version on a line of its own, such as "Version: 1.4.2", and something that shows whether the app is healthy; set the Status fields to read both.`;
}
