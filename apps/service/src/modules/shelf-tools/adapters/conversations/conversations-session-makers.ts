import { Injectable } from "@nestjs/common";
import { SessionThreads } from "../../../conversations/index.js";
import { RoleCards } from "../../../people/index.js";
import { SessionMakers, type SessionMaker } from "../../ports/session-makers.js";

@Injectable()
export class ConversationsSessionMakers extends SessionMakers {
  constructor(
    private readonly sessions: SessionThreads,
    private readonly roleCards: RoleCards,
  ) {
    super();
  }

  async makerIn(sessionId: string): Promise<SessionMaker | undefined> {
    const roleKey = await this.sessions.personInSession(sessionId);
    if (roleKey === undefined) return undefined;
    const [askedBy, threadId, role] = await Promise.all([
      this.sessions.askedByInSession(sessionId),
      this.sessions.threadInSession(sessionId),
      this.roleCards.find(roleKey),
    ]);
    return {
      roleKey,
      askedBy: askedBy && { userId: askedBy.userId, name: askedBy.name },
      threadId,
      mayUseWeb: role?.card.permissionProfile.web ?? false,
    };
  }
}
