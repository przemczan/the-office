import { Injectable } from "@nestjs/common";
import { SessionThreads } from "../../../conversations/index.js";
import { SessionMakers, type SessionMaker } from "../../ports/session-makers.js";

@Injectable()
export class ConversationsSessionMakers extends SessionMakers {
  constructor(private readonly sessions: SessionThreads) {
    super();
  }

  async makerIn(sessionId: string): Promise<SessionMaker | undefined> {
    const roleKey = await this.sessions.personInSession(sessionId);
    if (roleKey === undefined) return undefined;
    const [askedBy, threadId] = await Promise.all([
      this.sessions.askedByInSession(sessionId),
      this.sessions.threadInSession(sessionId),
    ]);
    return {
      roleKey,
      askedBy: askedBy && { userId: askedBy.userId, name: askedBy.name },
      threadId,
    };
  }
}
