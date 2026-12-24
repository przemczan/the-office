import { Injectable } from "@nestjs/common";
import { SessionStops, SessionThreads } from "../../../conversations/index.js";
import { RoleCards } from "../../../people/index.js";
import { AgentSessions, type PersonAuthor } from "../../ports/agent-sessions.js";

/** The sessions from Conversations, with the people's names from People. */
@Injectable()
export class ConversationsAgentSessions extends AgentSessions {
  constructor(
    private readonly sessions: SessionThreads,
    private readonly stops: SessionStops,
    private readonly roleCards: RoleCards,
  ) {
    super();
  }

  async authorIn(sessionId: string): Promise<PersonAuthor | undefined> {
    const roleKey = await this.sessions.personInSession(sessionId);
    if (roleKey === undefined) return undefined;
    const [name, threadId, taskId, askedBy] = await Promise.all([
      this.nameOf(roleKey),
      this.sessions.threadInSession(sessionId),
      this.sessions.taskInSession(sessionId),
      this.sessions.askedByInSession(sessionId),
    ]);
    return {
      kind: "person",
      roleKey,
      name,
      threadId: threadId ?? null,
      taskId: taskId ?? null,
      askedBy: askedBy ?? null,
    };
  }

  stopOf(sessionId: string): AbortSignal {
    return this.stops.signalOf(sessionId);
  }

  async nameOf(roleKey: string): Promise<string> {
    return (await this.roleCards.find(roleKey))?.card.name ?? this.roleCards.roleTitle(roleKey);
  }
}
