import type { FilesSpaceWorkChange } from "../domain/files-space-links.js";
import type { ChangedWork, KeptFilesSpaceChanges } from "../domain/files-space-work-changes.js";

/** Work's `files_space_changes`: the changes an Agent made for the work, as its History shows. */
export abstract class FilesSpaceWorkChangeRepository {
  /** The work's entry of the Stage run; undefined before its first change. */
  abstract ofStageRun(
    work: ChangedWork,
    stageRunId: string,
  ): Promise<KeptFilesSpaceChanges | undefined>;

  /** The Thread's latest entry on the work made outside any Stage run. */
  abstract latestOfThread(
    work: ChangedWork,
    threadId: string,
  ): Promise<KeptFilesSpaceChanges | undefined>;

  abstract add(entry: Omit<KeptFilesSpaceChanges, "id">): Promise<void>;

  /** Replaces the entry's changes. */
  abstract saveChanges(id: number, changes: readonly FilesSpaceWorkChange[]): Promise<void>;

  /** The work's entries, oldest first. */
  abstract of(work: ChangedWork): Promise<readonly KeptFilesSpaceChanges[]>;
}
