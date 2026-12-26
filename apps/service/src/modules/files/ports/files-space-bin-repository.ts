import type { BinItem } from "../domain/bin-item.js";

/** Where a page of the bin goes on: after this item, newest deleted first. */
export interface BinPageCursor {
  readonly deletedAt: Date;
  readonly id: string;
}

/**
 * Narrows the bin to what was at or below a path when deleted, to one entry's items, or to one
 * file's versions (its items replaced by a write).
 */
export type BinNarrowing =
  | { readonly kind: "all" }
  | { readonly kind: "below"; readonly path: string }
  | { readonly kind: "entry"; readonly entryId: string }
  | { readonly kind: "versions"; readonly entryId: string };

/**
 * Each Files space's bin (spec §2.17, "The bin"): what is in it, and what was deleted from it for
 * good, which stays recorded with when, so a link to it shows Deleted rather than Gone.
 */
export abstract class FilesSpaceBinRepository {
  abstract add(item: BinItem): Promise<void>;

  /** An item by its id, in the bin or deleted for good; undefined when there is none. */
  abstract get(filesSpaceId: string, id: string): Promise<BinItem | undefined>;

  /**
   * What is in the bin now, newest deleted first, `limit` at most, after `after`; with `name`, only
   * the items whose name holds it, any case.
   */
  abstract page(
    filesSpaceId: string,
    narrowing: BinNarrowing,
    after: BinPageCursor | undefined,
    limit: number,
    name?: string,
  ): Promise<readonly BinItem[]>;

  /** How many items `page` reads through, for a page's total. */
  abstract count(filesSpaceId: string, narrowing: BinNarrowing, name?: string): Promise<number>;

  /** How much a Files space's bin holds now of what was below a path, deleted folders' files too. */
  abstract bytesBelow(filesSpaceId: string, path: string): Promise<number>;

  /** Everything in a Files space's bin now. */
  abstract inBin(filesSpaceId: string): Promise<readonly BinItem[]>;

  /** What is in any Files space's bin past its delete-for-good day at `now`, `limit` at most. */
  abstract due(now: Date, limit: number): Promise<readonly BinItem[]>;

  /** Marks the items deleted for good at `at`; the rows stay. */
  abstract markDeletedForGood(
    filesSpaceId: string,
    ids: readonly string[],
    at: Date,
  ): Promise<void>;

  /** Forgets an item that left the bin by a restore. */
  abstract remove(filesSpaceId: string, id: string): Promise<void>;

  /**
   * The newest item in any Files space's bin now that holds an entry: under its own id, or among a
   * deleted folder's entries below it; undefined when no bin holds it.
   */
  abstract newestHolding(entryId: string): Promise<BinItem | undefined>;

  /**
   * The newest item in any Files space deleted from the bin for good that held an entry: under its
   * own id, or among a deleted folder's entries below it; undefined when none did.
   */
  abstract newestDeletedForGood(entryId: string): Promise<BinItem | undefined>;

  /** The newest item of each of these entries, in the bin or deleted for good, for links' states. */
  abstract latestOfEntries(filesSpaceId: string, entryIds: readonly string[]): Promise<BinItem[]>;
}
