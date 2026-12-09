// Search by name (spec §2.17, "Search"): over the index alone, never the storage, so it works
// while a Files space is Unreachable. Files' own copy of the words rule Work's search uses, as the
// two modules never import each other.

/** A search reads at most this many words of what was typed; the rest are left out. */
export const MAX_NAME_SEARCH_WORDS = 12;

/** How many files and folders a search answers, best first, as Work's search answers records. */
export const NAME_SEARCH_RESULT_LIMIT = 50;

/**
 * The words a search matches, each as the start of a word of a name: letters and digits only,
 * lower-cased, each once. Anything else separates words, so `spec.md` is `spec` and `md`, as the
 * names' searchable words are split.
 */
export function nameSearchWords(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words)].slice(0, MAX_NAME_SEARCH_WORDS);
}

/** A name's own words, as `nameSearchWords` splits a query. */
export function nameWords(name: string): string[] {
  return name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
