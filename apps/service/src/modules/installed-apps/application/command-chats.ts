import { Injectable } from "@nestjs/common";
import { commandsChatDraft, commandsChatTitle } from "../domain/commands-chat.js";
import { ProjectNotFound } from "../domain/installed-app-refused.js";
import { CommandChatRepository, CommandChatThreads } from "../ports/command-chats.js";
import { InstalledAppProjects } from "../ports/installed-app-projects.js";
import { InstalledApps } from "./installed-apps.js";

export interface CommandsChat {
  readonly threadId: string;
  readonly roleKey: string;
  /** The message for the user to review and send there. */
  readonly draft: string;
}

/**
 * Ask <Devops> to propose commands (spec §2.18): the chat it opens may propose for that one app,
 * whatever the app's own permissions; no other Thread may.
 */
@Injectable()
export class CommandChats {
  constructor(
    private readonly apps: InstalledApps,
    private readonly projects: InstalledAppProjects,
    private readonly chats: CommandChatRepository,
    private readonly threads: CommandChatThreads,
  ) {}

  async open(installedAppId: string): Promise<CommandsChat> {
    const { app, server } = await this.apps.get(installedAppId);
    const project = await this.projects.nameOf(app.projectId);
    if (project === undefined) throw new ProjectNotFound(app.projectId);
    const { threadId, roleKey } = await this.threads.start(commandsChatTitle(app.name));
    await this.chats.add({ threadId, installedAppId });
    return { threadId, roleKey, draft: commandsChatDraft(app, { project, server: server.name }) };
  }

  /** Whether the session's Thread was opened to propose this app's commands. */
  async mayPropose(sessionId: string, installedAppId: string): Promise<boolean> {
    const threadId = await this.threads.threadInSession(sessionId);
    return threadId !== undefined && (await this.chats.appOf(threadId)) === installedAppId;
  }
}
