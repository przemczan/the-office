import type { SharedCacheFillSource } from "../../projects/index.js";

/** What a fill of a Shared cache needs of the Projects (spec §5.5, "The Shared cache"). */
export abstract class SharedCacheSources {
  abstract all(): Promise<readonly SharedCacheFillSource[]>;

  /** Undefined when there is no such Project. */
  abstract find(projectId: string): Promise<SharedCacheFillSource | undefined>;

  /**
   * What the files that start a fill are on the base branch as last fetched, with no fetch now;
   * undefined with no files listed, or no commit known.
   */
  abstract baseDigest(projectId: string): Promise<string | undefined>;

  /** The base branch's commit, fetched now; throws, in the user's words, when git fails. */
  abstract freshBase(projectId: string): Promise<string>;

  /** Writes the commit's files into the fill's own checkout; answers its folder. */
  abstract checkOut(projectId: string, fillId: string, commit: string): Promise<string>;

  abstract logFileOf(fillId: string): string;

  /** Removes the fill's checkout and log. */
  abstract remove(fillId: string): Promise<void>;

  /** Removes what fills the last run of The Office cut off left; before any fill. */
  abstract sweep(): Promise<void>;

  abstract onSettingChanged(listener: () => void): void;
}
