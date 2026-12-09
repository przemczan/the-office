import type { MadeBy } from "./files-space-events.js";
import type { HistoryChange } from "./files-space-records.js";

/**
 * One change of a Files space's History (spec §2.17, "A Files space's History"): what changed, who
 * made it and who asked, the entry it changed by id, and its path, and a move's, rename's or copy's
 * target, as they were then.
 */
export interface HistoryEntryToKeep {
  readonly filesSpaceId: string;
  readonly change: HistoryChange;
  /** Null for a change of the whole Files space (the bin emptied, its storage changed). */
  readonly entryId: string | null;
  readonly path: string | null;
  /** A move's, rename's or copy's target; null otherwise. */
  readonly toPath: string | null;
  /** What the change needs beyond its paths, such as a move's target Files space or a copy's source. */
  readonly detail: Readonly<Record<string, unknown>> | null;
  readonly madeBy: MadeBy;
  readonly at: Date;
}

export interface HistoryEntry extends HistoryEntryToKeep {
  readonly id: number;
}
