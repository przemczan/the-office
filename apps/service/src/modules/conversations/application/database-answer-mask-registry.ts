import { Injectable } from "@nestjs/common";
import type { DatabaseAnswerMask } from "../ports/database-answer-mask.js";
import { NO_MASK, type TextMask } from "../ports/project-output-masks.js";

/**
 * The mask of `query_database`'s answers, given by Installed apps as The Office starts: it opens
 * chats through Conversations, so Conversations can't ask it directly (the module template's
 * registry). With none registered, nothing is hidden.
 */
@Injectable()
export class DatabaseAnswerMaskRegistry {
  private registered: DatabaseAnswerMask = () => Promise.resolve(NO_MASK);

  register(mask: DatabaseAnswerMask): void {
    this.registered = mask;
  }

  current(): Promise<TextMask> {
    return this.registered();
  }
}
