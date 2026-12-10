import { Injectable } from "@nestjs/common";
import { threadLinkPlaces, type ThreadLinkPlace } from "../domain/files-space-mention.js";
import { ThreadFilesSpaceMentions } from "../ports/files-space-mentions.js";

/**
 * The Threads that link a Files space's file or folder by Mention, in a message or a Decision's
 * context, chats included (spec §2.17, "Where files and folders are linked"). Shaped as Files'
 * `LinkedFromFiller`, which the composition root adds it as: Conversations never imports Files.
 */
@Injectable()
export class ThreadLinkedFrom {
  constructor(private readonly mentions: ThreadFilesSpaceMentions) {}

  /** The Threads that mention one entry, each once, the newest first, and how many there are. */
  async linkedFrom(
    entryId: string,
  ): Promise<{ readonly places: readonly ThreadLinkPlace[]; readonly total: number }> {
    const places = threadLinkPlaces(await this.mentions.mentionsOf([entryId]));
    return { places, total: places.length };
  }

  /** Each Thread that mentions any of these entries, once per entry it mentions. */
  async placesLinking(entryIds: readonly string[]): Promise<
    readonly {
      readonly entryId: string;
      readonly place: { readonly kind: "thread"; readonly id: string };
    }[]
  > {
    const records = await this.mentions.mentionsOf(entryIds);
    const seen = new Set<string>();
    return records.flatMap(({ entryId, threadId }) => {
      const key = `${entryId}\u0000${threadId}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ entryId, place: { kind: "thread" as const, id: threadId } }];
    });
  }
}
