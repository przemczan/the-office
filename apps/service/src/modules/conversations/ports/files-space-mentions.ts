import type {
  FilesSpaceEntryAddress,
  MentionedEntryState,
  MentionedFolderReading,
  ThreadMentionRecord,
} from "../domain/files-space-mention.js";

/** Who reads a mentioned folder: the Thread's person, whose Authority rules the read. */
export interface MentionReader {
  readonly threadId: string;
  readonly roleKey: string;
  /** The Thread's session, undefined while none has started yet. */
  readonly sessionId: string | undefined;
}

/**
 * What reads the files and folders a message mentions: Files, through the composition root, as
 * Files reads Threads' sessions through Conversations (the module template's registry).
 */
export interface FilesSpaceMentionSource {
  /** Each address's state, in the order asked. */
  statesOf(addresses: readonly FilesSpaceEntryAddress[]): Promise<readonly MentionedEntryState[]>;
  /** A folder's listing one level deep, at most `limit` entries, as `reader`'s Authority allows. */
  readFolder(
    reader: MentionReader,
    address: FilesSpaceEntryAddress,
    limit: number,
  ): Promise<MentionedFolderReading>;
}

/** The Mentions this module keeps (`thread_files_space_mentions`), as its readers read them. */
export abstract class ThreadFilesSpaceMentions {
  /**
   * Every Mention of these entries, in messages and Decisions' contexts, by the entry's id alone:
   * a move to another Files space keeps it, and the Mention follows.
   */
  abstract mentionsOf(entryIds: readonly string[]): Promise<readonly ThreadMentionRecord[]>;

  /** Each entry linked in these Decisions' contexts, by address, each once. */
  abstract inDecisions(decisionIds: readonly string[]): Promise<readonly FilesSpaceEntryAddress[]>;
}
