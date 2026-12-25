import { Injectable } from "@nestjs/common";
import type { ServerMention } from "../domain/mention.js";
import type { ServerMentionSource } from "../ports/server-mentions.js";

/**
 * Reads the Servers and Installed apps a message mentions, through Installed apps, which registers
 * its source as The Office starts. With none registered, each reads as one The Office doesn't have.
 */
@Injectable()
export class ServerMentionRegistry {
  private registered: ServerMentionSource | undefined;

  register(source: ServerMentionSource): void {
    this.registered = source;
  }

  async recordFor(roleKey: string, mention: ServerMention): Promise<string | undefined> {
    return this.registered?.recordFor(roleKey, mention);
  }
}
