import { Injectable } from "@nestjs/common";
import { ThreadCards, ThreadNotFound, ThreadService } from "../../../conversations/index.js";
import { ToolThreads, type ToolVersionMade } from "../../ports/tool-threads.js";

@Injectable()
export class ConversationsToolThreads extends ToolThreads {
  constructor(
    private readonly threads: ThreadService,
    private readonly cards: ThreadCards,
  ) {
    super();
  }

  async chatOf(threadId: string): Promise<string | undefined> {
    try {
      const { home, roleKey } = await this.threads.read(threadId);
      return home.kind === "chat" ? roleKey : undefined;
    } catch (error) {
      if (error instanceof ThreadNotFound) return undefined;
      throw error;
    }
  }

  postVersion(sessionId: string, made: ToolVersionMade): Promise<void> {
    return this.cards.postShelfToolVersion(sessionId, made);
  }
}
