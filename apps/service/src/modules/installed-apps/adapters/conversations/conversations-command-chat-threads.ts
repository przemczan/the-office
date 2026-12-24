import { Injectable } from "@nestjs/common";
import {
  ChatNotFound,
  SessionThreads,
  ThreadRefused,
  ThreadService,
} from "../../../conversations/index.js";
import { Duties } from "../../../people/index.js";
import { NOBODY_ONBOARDS_PROJECTS } from "../../../projects/index.js";
import { InstalledAppRefused } from "../../domain/installed-app-refused.js";
import { CommandChatThreads } from "../../ports/command-chats.js";

/** The chats from Conversations, with the duty's holder from People. */
@Injectable()
export class ConversationsCommandChatThreads extends CommandChatThreads {
  constructor(
    private readonly duties: Duties,
    private readonly threads: ThreadService,
    private readonly sessions: SessionThreads,
  ) {
    super();
  }

  async start(title: string): Promise<{ readonly threadId: string; readonly roleKey: string }> {
    const holder = await this.duties.holderOf("onboards-projects");
    if (holder === undefined) throw new InstalledAppRefused([NOBODY_ONBOARDS_PROJECTS]);
    try {
      const thread = await this.threads.startInChat(holder, title);
      return { threadId: thread.id, roleKey: thread.roleKey };
    } catch (error) {
      if (error instanceof ThreadRefused) throw new InstalledAppRefused(error.reasons);
      if (error instanceof ChatNotFound) throw new InstalledAppRefused([NOBODY_ONBOARDS_PROJECTS]);
      throw error;
    }
  }

  threadInSession(sessionId: string): Promise<string | undefined> {
    return this.sessions.threadInSession(sessionId);
  }
}
