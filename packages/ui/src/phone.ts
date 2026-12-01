import { useSyncExternalStore } from "react";

// Read through `matchMedia` and not CSS, so a component can render another shape on a phone and
// jsdom, which applies no CSS, can test it.

/** A phone: the width the shell's phone block and the windows' full-screen layout start at. */
const PHONE_QUERY = "(max-width: 600px)";
/** A screen with no hover, such as a phone's, where only a press can show a mark's words. */
const NO_HOVER_QUERY = "(hover: none)";

function matchesQuery(query: string): () => boolean {
  return () => window.matchMedia(query).matches;
}

function subscribeToQuery(query: string): (onChange: () => void) => () => void {
  return (onChange) => {
    const list = window.matchMedia(query);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  };
}

/** Rendered on a server, no screen is known: the wide one with a pointer. */
const serverSnapshot = (): boolean => false;

const screenIsPhone = matchesQuery(PHONE_QUERY);
const subscribeToPhone = subscribeToQuery(PHONE_QUERY);
const screenHasNoHover = matchesQuery(NO_HOVER_QUERY);
const subscribeToHover = subscribeToQuery(NO_HOVER_QUERY);

/** Whether the browser window is 600px wide or less now, for code that runs outside a component. */
export const isPhoneNow = screenIsPhone;

/** Whether the browser window is 600px wide or less. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribeToPhone, screenIsPhone, serverSnapshot);
}

/** Whether the screen has no hover: tooltips and hover-only actions can't work on it. */
export function useNoHover(): boolean {
  return useSyncExternalStore(subscribeToHover, screenHasNoHover, serverSnapshot);
}
