import { vi } from "vitest";

/** The queries of a phone: a window of 600px or less, and a screen with no hover. */
export const PHONE_QUERY = "(max-width: 600px)";
export const NO_HOVER_QUERY = "(hover: none)";

/**
 * A browser window whose media queries match as given and can change, as a turned phone's do. The
 * returned function changes whether a query matches and tells the listeners.
 */
export function stubScreen(
  matching: ReadonlySet<string>,
): (query: string, matches: boolean) => void {
  const matched = new Set(matching);
  const listeners = new Map<string, Set<() => void>>();
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const forQuery = listeners.get(query) ?? new Set<() => void>();
    listeners.set(query, forQuery);
    return {
      get matches() {
        return matched.has(query);
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => forQuery.add(listener),
      removeEventListener: (_: string, listener: () => void) => forQuery.delete(listener),
    } as unknown as MediaQueryList;
  });
  return (query, matches) => {
    if (matches) matched.add(query);
    else matched.delete(query);
    for (const listener of listeners.get(query) ?? []) listener();
  };
}
