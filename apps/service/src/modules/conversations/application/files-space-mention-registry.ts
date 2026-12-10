import { Injectable } from "@nestjs/common";
import { readEach } from "../../../platform/database/fan-out.js";
import {
  FOLDER_LINK_LISTING,
  type FilesSpaceMention,
  type MentionedFilesSpaceEntry,
} from "../domain/files-space-mention.js";
import type { FilesSpaceMentionSource, MentionReader } from "../ports/files-space-mentions.js";

/**
 * Reads the files and folders a message mentions, through Files, given by the composition root as
 * The Office starts: Files reads Threads' sessions through Conversations, so Conversations can't ask
 * it directly (the module template's registry). With none registered, each mention reads as one
 * whose name can't be resolved; it never throws for that.
 */
@Injectable()
export class FilesSpaceMentionRegistry {
  private registered: FilesSpaceMentionSource | undefined;

  register(source: FilesSpaceMentionSource): void {
    this.registered = source;
  }

  /**
   * Each mention as it stands now, in the order given, a folder that is there with its listing up
   * to the folder link listing, as `reader`'s Authority allows.
   */
  async read(
    reader: MentionReader,
    mentions: readonly FilesSpaceMention[],
  ): Promise<MentionedFilesSpaceEntry[]> {
    if (mentions.length === 0) return [];
    const source = this.registered;
    if (!source) return mentions.map((mention) => ({ mention, state: undefined }));
    const states = await source.statesOf(mentions);
    const stated = mentions.map((mention, index) => ({ mention, state: states[index] }));
    return readEach(stated, async ({ mention, state }): Promise<MentionedFilesSpaceEntry> => {
      if (state?.state !== "there" || state.kind !== "folder") return { mention, state };
      const folder = await source.readFolder(reader, mention, FOLDER_LINK_LISTING);
      return { mention, state, folder };
    });
  }
}
