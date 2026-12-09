import type { HistoryEntry, HistoryEntryToKeep } from "../domain/history-entry.js";

/**
 * Narrows the History to changes at or below a folder's path (its path then, or its own and its
 * entries' changes since), or to one file's changes by its id, which it keeps through a move.
 */
export type HistoryNarrowing =
  | { readonly kind: "all" }
  | {
      readonly kind: "below";
      readonly path: string;
      /** The ids of the folder and everything below it now. */
      readonly entryIds: readonly string[];
    }
  | { readonly kind: "entry"; readonly entryId: string };

/**
 * Each Files space's History (spec §2.17, "A Files space's History"), kept until the Files space is
 * removed, which deletes it with the Files space's row.
 */
export abstract class FilesSpaceHistoryRepository {
  abstract add(entry: HistoryEntryToKeep): Promise<HistoryEntry>;

  /** Newest first, `limit` at most, after the entry `after` (by id, newer ids being later). */
  abstract page(
    filesSpaceId: string,
    narrowing: HistoryNarrowing,
    after: number | undefined,
    limit: number,
  ): Promise<readonly HistoryEntry[]>;

  /** How many entries the narrowed History holds in all. */
  abstract count(filesSpaceId: string, narrowing: HistoryNarrowing): Promise<number>;
}
