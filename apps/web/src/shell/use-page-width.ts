import { useSyncExternalStore } from "react";

/** The 900px of a narrow window, less the rail: a page folds by its own width, as the chat drawer takes some. */
const NARROW_PAGE_WIDTH_PX = 844;

/**
 * A wide page (UI rules 4.1 "Wide pages"): from here a page may add a column. The one page width
 * above the standard layout a stylesheet's `@container page` query may name (wide-tier.test.ts).
 */
export const WIDE_PAGE_WIDTH_PX = 1800;

/** The page's part of the shell; `.shell-main` is also the CSS's `page` container. */
function pageElement(): Element | null {
  return document.querySelector(".shell-main");
}

/** Whether the page has too little room for a side column, and folds it into a drawer. */
export function useNarrowPage(): boolean {
  return useSyncExternalStore(subscribeToPageWidth, pageIsNarrow);
}

/** Whether the page is wide, for a layout that moves blocks to another column, which CSS can't. */
export function useWidePage(): boolean {
  return useSyncExternalStore(subscribeToPageWidth, pageIsWide);
}

function subscribeToPageWidth(changed: () => void): () => void {
  const page = pageElement();
  if (!page) return () => undefined;
  const resizing = new ResizeObserver(changed);
  resizing.observe(page);
  return () => resizing.disconnect();
}

function pageIsNarrow(): boolean {
  const page = pageElement();
  return page !== null && page.clientWidth <= NARROW_PAGE_WIDTH_PX;
}

function pageIsWide(): boolean {
  const page = pageElement();
  return page !== null && page.clientWidth >= WIDE_PAGE_WIDTH_PX;
}
