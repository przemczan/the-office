import type { ShelfToolMention } from "../domain/mention.js";

/** Tells of the Shelf tools a message mentions (spec §2.4); Shelf tools implements it. */
export interface ShelfToolMentionSource {
  /** The tool's record as an Agent reads it, or undefined when it isn't on the shelf. */
  recordFor(mention: ShelfToolMention): Promise<string | undefined>;
}
