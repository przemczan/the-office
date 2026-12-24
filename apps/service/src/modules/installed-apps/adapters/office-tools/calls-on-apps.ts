import { Injectable } from "@nestjs/common";
import type { OfficeToolCall } from "../../../engine/index.js";
import { InstalledApps, type AppOnServer } from "../../application/installed-apps.js";
import { NotesRead } from "../../application/notes-read.js";
import type { RefusedCall, RunAsked } from "../../domain/agent-calls.js";
import { InstalledAppNotFound } from "../../domain/installed-app-refused.js";
import type { Approver } from "../../domain/record.js";
import { AgentSessions } from "../../ports/agent-sessions.js";
import { notesWords, placeWords } from "./words-for-agents.js";

/** What every tool that runs something on an Installed app asks of a call before and after it. */
@Injectable()
export class CallsOnApps {
  constructor(
    private readonly apps: InstalledApps,
    private readonly sessions: AgentSessions,
    private readonly notesRead: NotesRead,
  ) {}

  async foundOrRefusal(id: string): Promise<AppOnServer | string> {
    try {
      return await this.apps.get(id);
    } catch (error) {
      if (error instanceof InstalledAppNotFound) return error.message;
      throw error;
    }
  }

  /** Answers the Notes in place of the session's first run on the app, and again once they change. */
  notesFirst(found: AppOnServer, { sessionId }: OfficeToolCall): string | undefined {
    if (!this.notesRead.mustRead(sessionId, found.app)) return undefined;
    this.notesRead.markRead(sessionId, found.app);
    return `Nothing ran yet: read the Notes of ${placeWords(found)} first, then make the same call again if it still holds.\n\n${notesWords(found)}`;
  }

  async recordRefused(
    { app }: AppOnServer,
    refused: RefusedCall,
    { sessionId }: OfficeToolCall,
    reason: string,
  ): Promise<void> {
    const by = await this.sessions.authorIn(sessionId);
    if (by !== undefined) await this.apps.recordRefused(app.id, refused, by, reason);
  }

  /** Who asks and who approved it; undefined for a session no Thread has now. */
  async askedIn(call: OfficeToolCall): Promise<RunAsked | undefined> {
    const by = await this.sessions.authorIn(call.sessionId);
    return by && { by, approvedBy: await this.approverOf(call), ruledOn: call.ruledOn };
  }

  private async approverOf({
    allowedBy,
    allowedByConsultant: roleKey,
  }: OfficeToolCall): Promise<Approver | null> {
    if (allowedBy !== undefined) return { kind: "user", ...allowedBy };
    if (roleKey === undefined) return null;
    return { kind: "person", roleKey, name: await this.sessions.nameOf(roleKey) };
  }
}
