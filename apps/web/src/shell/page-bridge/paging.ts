import { PAGE_RESULT_MAX_CHARACTERS } from "@the-office/contracts";

const DEFAULT_LIMIT = 50;

export interface ListParams {
  readonly limit?: number | undefined;
  readonly before?: number | undefined;
}

export interface NewestFirstPage<Item> {
  items: Item[];
  remaining: number;
  nextBefore: number | null;
}

/**
 * The entries with a `sequence` below `before`, newest first, `limit` at most and few enough to fit
 * one tool result; `nextBefore` is the oldest shown entry's sequence while older ones remain.
 */
export function newestFirstPage<Item extends { readonly sequence: number }>(
  entries: readonly Item[],
  { limit = DEFAULT_LIMIT, before }: ListParams,
  maxCharacters: number = PAGE_RESULT_MAX_CHARACTERS,
): NewestFirstPage<Item> {
  const older = entries
    .filter((entry) => before === undefined || entry.sequence < before)
    .toSorted((a, b) => b.sequence - a.sequence);
  let items = older.slice(0, limit);
  // The page leaves room for the fields around the items.
  const room = maxCharacters - 200;
  while (items.length > 1 && JSON.stringify(items).length > room) {
    items = items.slice(0, Math.max(1, Math.floor(items.length / 2)));
  }
  const remaining = older.length - items.length;
  const last = items.at(-1);
  return { items, remaining, nextBefore: remaining > 0 && last ? last.sequence : null };
}
