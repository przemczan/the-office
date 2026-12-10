import { useLayoutEffect, useState, type RefObject } from "react";

// A long folder's rows are drawn as they scroll into view (spec screens/files-spaces.md, "Listing"),
// so a folder of thousands of entries opens at once. The page scrolls, not the listing, so the rows
// in view are worked out from the listing's place in its scrolling parent (`.shell-main`).

/** Rows drawn before the first measure, and where the window can't be measured, as in jsdom. */
const FIRST_ROWS = 60;
/** Rows drawn beyond each edge of the view, so a quick scroll doesn't show a gap. */
const OVERSCAN = 12;

export interface RowWindow {
  /** The first row drawn. */
  readonly start: number;
  /** One past the last row drawn. */
  readonly end: number;
  /** Each row's height in px, as measured, for the space the rows not drawn take. */
  readonly rowHeight: number;
}

/**
 * The rows of `count` to draw in `body`, each `fallbackHeight` high until a drawn row is measured
 * (its height changes with the page's width and on a phone).
 */
export function useWindowedRows(
  body: RefObject<HTMLElement | null>,
  count: number,
  fallbackHeight: number,
): RowWindow {
  const [shown, setShown] = useState<RowWindow>({
    start: 0,
    end: Math.min(count, FIRST_ROWS),
    rowHeight: fallbackHeight,
  });
  useLayoutEffect(() => {
    const element = body.current;
    if (!element) return;
    const scroller = scrollingParentOf(element);
    const measure = (): void => {
      const row = element.querySelector<HTMLElement>("[data-row-index]");
      const rowHeight = row !== null && row.offsetHeight > 0 ? row.offsetHeight : fallbackHeight;
      const next = rowsInView(element, scroller, count, rowHeight);
      setShown((before) =>
        before.start === next.start &&
        before.end === next.end &&
        before.rowHeight === next.rowHeight
          ? before
          : next,
      );
    };
    measure();
    const scrolled: HTMLElement | Window = scroller ?? window;
    scrolled.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      scrolled.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [body, count, fallbackHeight]);
  return { ...shown, end: Math.min(shown.end, count) };
}

function rowsInView(
  element: HTMLElement,
  scroller: HTMLElement | null,
  count: number,
  rowHeight: number,
): RowWindow {
  const viewTop = scroller?.getBoundingClientRect().top ?? 0;
  const viewHeight = scroller?.clientHeight ?? window.innerHeight;
  if (viewHeight <= 0) return { start: 0, end: Math.min(count, FIRST_ROWS), rowHeight };
  const top = element.getBoundingClientRect().top - viewTop;
  const start = Math.min(count, Math.max(0, Math.floor(-top / rowHeight) - OVERSCAN));
  const end = Math.min(
    count,
    Math.max(start, Math.ceil((viewHeight - top) / rowHeight) + OVERSCAN),
  );
  return { start, end, rowHeight };
}

function scrollingParentOf(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}
