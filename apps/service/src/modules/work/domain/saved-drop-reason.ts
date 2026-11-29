import { SavedDropReasonAdded, SavedDropReasonRenamed } from "./saved-drop-reason-events.js";
import { SavedDropReasonRefused } from "./saved-drop-reason-refused.js";

/** The most Saved Drop reasons the Office-wide list holds. */
export const SAVED_DROP_REASONS_MAX = 100;
/** The most characters a Drop reason's words hold. */
export const DROP_REASON_WORDS_MAX = 500;

/** One of the Office-wide list of reasons offered at every Drop (glossary: Drop reason). */
export interface SavedDropReason {
  readonly id: string;
  readonly words: string;
  readonly addedAt: Date;
  /** When a Drop last used it; null while none has. */
  readonly lastUsedAt: Date | null;
}

/** Whether two sets of words are the same reason, ignoring case and the space around them. */
export function sameDropReasonWords(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** The list as offered: the last used first, those not used yet after, by when added, newest first. */
export function inOfferedOrder(reasons: readonly SavedDropReason[]): SavedDropReason[] {
  return reasons.toSorted((a, b) => {
    if (a.lastUsedAt && b.lastUsedAt && a.lastUsedAt.getTime() !== b.lastUsedAt.getTime()) {
      return b.lastUsedAt.getTime() - a.lastUsedAt.getTime();
    }
    if (a.lastUsedAt && !b.lastUsedAt) return -1;
    if (!a.lastUsedAt && b.lastUsedAt) return 1;
    return b.addedAt.getTime() - a.addedAt.getTime() || a.id.localeCompare(b.id);
  });
}

function wordsProblems(words: string, others: readonly SavedDropReason[]): string[] {
  if (words === "") return ["Write the reason's words."];
  if (words.length > DROP_REASON_WORDS_MAX) {
    return [`A Drop reason may be at most ${DROP_REASON_WORDS_MAX} characters.`];
  }
  return others.some((each) => sameDropReasonWords(each.words, words))
    ? [`Another saved reason already has those words: "${words}".`]
    : [];
}

/** Adds a reason with the words; refuses with every reason. */
export function addSavedDropReason(
  id: string,
  given: string,
  existing: readonly SavedDropReason[],
  addedAt: Date,
): { readonly savedDropReason: SavedDropReason; readonly event: SavedDropReasonAdded } {
  const words = given.trim();
  const problems = [
    ...(existing.length >= SAVED_DROP_REASONS_MAX
      ? [`The list holds ${SAVED_DROP_REASONS_MAX} reasons: remove one first.`]
      : []),
    ...wordsProblems(words, existing),
  ];
  if (problems.length > 0) throw new SavedDropReasonRefused(problems);
  const savedDropReason: SavedDropReason = { id, words, addedAt, lastUsedAt: null };
  return { savedDropReason, event: new SavedDropReasonAdded(savedDropReason) };
}

/** Gives the reason new words; refuses with every reason when another one has them. */
export function renameSavedDropReason(
  reason: SavedDropReason,
  given: string,
  existing: readonly SavedDropReason[],
): { readonly savedDropReason: SavedDropReason; readonly event: SavedDropReasonRenamed } {
  const words = given.trim();
  const problems = wordsProblems(
    words,
    existing.filter(({ id }) => id !== reason.id),
  );
  if (problems.length > 0) throw new SavedDropReasonRefused(problems);
  const savedDropReason: SavedDropReason = { ...reason, words };
  return { savedDropReason, event: new SavedDropReasonRenamed(savedDropReason) };
}
