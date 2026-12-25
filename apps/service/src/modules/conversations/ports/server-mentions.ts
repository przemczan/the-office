import type { ServerMention } from "../domain/mention.js";

/**
 * What tells of a Server or an Installed app a message mentions: Installed apps, which registers
 * itself as The Office starts, as it asks Conversations already (the module template's registry).
 */
export interface ServerMentionSource {
  /**
   * Its record as the person in the Role keyed `roleKey` may read it, now; undefined when The
   * Office has no such Server or app.
   */
  recordFor(roleKey: string, mention: ServerMention): Promise<string | undefined>;
}
