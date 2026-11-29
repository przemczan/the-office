import type { SavedDropReason } from "../domain/saved-drop-reason.js";

/** Where Saved Drop reasons are kept. */
export abstract class SavedDropReasonRepository {
  abstract add(reason: SavedDropReason): Promise<void>;

  /** Every Saved Drop reason, in no promised order. */
  abstract list(): Promise<readonly SavedDropReason[]>;

  /** Whether there was such a reason to change. */
  abstract rename(id: string, words: string): Promise<boolean>;

  /** Whether there was such a reason to remove. */
  abstract remove(id: string): Promise<boolean>;

  /** Stamps the reason with these words, ignoring case, used at the time; the reason, if any. */
  abstract markUsed(words: string, at: Date): Promise<SavedDropReason | undefined>;
}
