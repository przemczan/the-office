import type { WorkMention } from "../domain/files-space-mentions.js";

/**
 * Work's `work_files_space_mentions`: the files and folders its texts mention. A Description's,
 * a Plan's, an Idea's notes' and an Initiative's outcome's are kept by their records' repositories
 * in the transaction that writes the text; a Handover note's here, once its Stage run ended.
 */
export abstract class WorkFilesSpaceMentions {
  /** The Stage runs of the Task whose Handover note's Mentions are recorded. */
  abstract recordedStageRuns(taskId: string): Promise<ReadonlySet<string>>;

  /**
   * Records Handover notes' Mentions, those of a Stage run already recorded left out, so two calls
   * at once record each run's once.
   */
  abstract addHandoverNoteMentions(mentions: readonly WorkMention[]): Promise<void>;

  /**
   * Every Mention of any of `entryIds`, oldest first, by the entry's id alone: a move to another
   * Files space keeps it, and the Mention follows.
   */
  abstract mentioning(entryIds: readonly string[]): Promise<readonly WorkMention[]>;
}
