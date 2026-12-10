import type { Author } from "./author.js";
import type { ChangedWorkKind, FilesSpaceWorkChange } from "./files-space-links.js";

// The changes an Agent made in the Files spaces for a Task or an Initiative, as its History shows
// them (spec §2.17, "Changes on the work's History"): one entry per Stage run listing the files it
// changed, so a busy Stage doesn't flood the History, and one per turn of any other Thread.

/** The Task or Initiative whose History shows the changes. */
export interface ChangedWork {
  readonly kind: ChangedWorkKind;
  readonly id: string;
}

/** One entry of the changes on the work's History, as it is kept. */
export interface KeptFilesSpaceChanges {
  readonly id: number;
  readonly work: ChangedWork;
  /** The Stage run that made them; undefined for another Thread's turn. */
  readonly stageRunId: string | undefined;
  readonly threadId: string | undefined;
  readonly changes: readonly FilesSpaceWorkChange[];
  readonly madeBy: Author;
  /** When its first change was made. */
  readonly at: Date;
}

/** Where a change goes: onto a kept entry, or a new one for its Stage run or its Thread's turn. */
export type ChangesEntryChoice =
  | { readonly kind: "append"; readonly id: number }
  | { readonly kind: "new"; readonly stageRunId: string | undefined };

/**
 * Where a change the Thread's session made goes. A Stage Thread's change, made while its Stage
 * runs (`runningStageRunId`), goes onto that run's entry, made at its first. Any other Thread's
 * goes onto its latest entry when that entry began in the turn running now (at or after
 * `turnStartedAt`, which Conversations keeps), so a stopped, failed or restarted turn never joins
 * the next; otherwise a new entry.
 */
export function changesEntryFor({
  runningStageRunId,
  ofStageRun,
  latestOfThread,
  turnStartedAt,
}: {
  readonly runningStageRunId: string | undefined;
  /** The kept entry of `runningStageRunId`, if any. */
  readonly ofStageRun: Pick<KeptFilesSpaceChanges, "id"> | undefined;
  /** The Thread's latest entry made outside any Stage run, if any. */
  readonly latestOfThread: Pick<KeptFilesSpaceChanges, "id" | "at"> | undefined;
  /** When the Thread's running turn began; undefined while it waits, or when that isn't known. */
  readonly turnStartedAt: Date | undefined;
}): ChangesEntryChoice {
  if (runningStageRunId !== undefined) {
    return ofStageRun
      ? { kind: "append", id: ofStageRun.id }
      : { kind: "new", stageRunId: runningStageRunId };
  }
  // A turn whose start isn't known begins its own entry: joining could merge two turns' changes.
  if (
    latestOfThread !== undefined &&
    turnStartedAt !== undefined &&
    latestOfThread.at.getTime() >= turnStartedAt.getTime()
  ) {
    return { kind: "append", id: latestOfThread.id };
  }
  return { kind: "new", stageRunId: undefined };
}

/** An entry's changes with one more, the same change of the same entry and path kept once. */
export function withChange(
  changes: readonly FilesSpaceWorkChange[],
  change: FilesSpaceWorkChange,
): FilesSpaceWorkChange[] {
  const same = changes.some(
    (kept) =>
      kept.change === change.change &&
      kept.filesSpaceId === change.filesSpaceId &&
      kept.entryId === change.entryId &&
      kept.path === change.path &&
      kept.toPath === change.toPath,
  );
  return same ? [...changes] : [...changes, change];
}

/** An entry's words on the History: how many changes, in how many Files spaces. */
export function filesSpaceChangesWords(changes: readonly FilesSpaceWorkChange[]): string {
  const count = changes.length === 1 ? "1 change" : `${changes.length} changes`;
  const spaces = new Set(changes.map(({ filesSpaceId }) => filesSpaceId)).size;
  return spaces === 1
    ? `Made ${count} in a Files space`
    : `Made ${count} in ${spaces} Files spaces`;
}

/** How many of an entry's changes an Agent reads on the History; the rest are counted. */
export const LISTED_CHANGES = 20;

/**
 * The entry's changes as an Agent reads them under its History line: the first `LISTED_CHANGES`,
 * then how many more, so a Stage writing thousands of files doesn't flood a session's context.
 */
export function filesSpaceChangeLines(changes: readonly FilesSpaceWorkChange[]): string[] {
  const more = changes.length - LISTED_CHANGES;
  return [
    ...changes.slice(0, LISTED_CHANGES).map((change) => `  - ${filesSpaceChangeLine(change)}`),
    ...(more > 0 ? [`  - and ${more} more`] : []),
  ];
}

/** One line per change, as an Agent reads the History: what, and the path. */
export function filesSpaceChangeLine({ change, path, toPath }: FilesSpaceWorkChange): string {
  const where = path === null ? "" : ` ${path}`;
  const to = toPath === null ? "" : ` → ${toPath}`;
  return `${change}${where}${to}`;
}
