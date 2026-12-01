import { useEffect } from "react";

/** How close to the top or bottom of the scrolling element the pointer scrolls it, in pixels. */
const EDGE_ZONE = 48;
/** The most it scrolls in one frame, at the very edge. */
const MAX_STEP = 24;
/** A drag that sends no `dragover` for this long has left the window: it stops scrolling. */
const SILENCE_MS = 600;

interface Edges {
  readonly top: number;
  readonly bottom: number;
}

/**
 * While `active` (a drag is on), scrolls the vertically scrolling element under the pointer when the
 * pointer is within `EDGE_ZONE` of its top or bottom edge, faster the nearer the edge: a browser
 * doesn't, so a card could not be dragged past what shows. Stops as the drag ends or the pointer
 * leaves the zone.
 */
export function useDragEdgeScroll(active: boolean): void {
  useEffect(() => {
    if (!active) return undefined;
    let pointer:
      { readonly y: number; readonly scroller: Element; readonly at: number } | undefined;
    let frame = 0;

    const onDragOver = (event: DragEvent): void => {
      const scroller = event.target instanceof Element ? scrollerOf(event.target) : undefined;
      pointer = scroller && { y: event.clientY, scroller, at: performance.now() };
    };
    const step = (): void => {
      if (pointer && performance.now() - pointer.at < SILENCE_MS) {
        pointer.scroller.scrollBy({ top: scrollStep(pointer.y, edgesOf(pointer.scroller)) });
      }
      frame = requestAnimationFrame(step);
    };

    document.addEventListener("dragover", onDragOver);
    frame = requestAnimationFrame(step);
    return () => {
      document.removeEventListener("dragover", onDragOver);
      cancelAnimationFrame(frame);
    };
  }, [active]);
}

/** The nearest ancestor of `element` that scrolls vertically, else the page. */
function scrollerOf(element: Element): Element | undefined {
  for (let each: Element | null = element; each; each = each.parentElement) {
    const { overflowY } = getComputedStyle(each);
    if ((overflowY === "auto" || overflowY === "scroll") && each.scrollHeight > each.clientHeight) {
      return each;
    }
  }
  return document.scrollingElement ?? undefined;
}

/** The visible top and bottom of the scroller: the window's own for the page. */
function edgesOf(scroller: Element): Edges {
  if (scroller === document.scrollingElement) return { top: 0, bottom: window.innerHeight };
  const { top, bottom } = scroller.getBoundingClientRect();
  return { top: Math.max(top, 0), bottom: Math.min(bottom, window.innerHeight) };
}

/**
 * How far to scroll in one frame with the pointer at `y`: up (negative) near the top edge, down
 * near the bottom edge, faster the nearer it; none elsewhere.
 */
export function scrollStep(y: number, { top, bottom }: Edges): number {
  const fromTop = y - top;
  const fromBottom = bottom - y;
  if (fromTop >= 0 && fromTop < EDGE_ZONE) return -speedAt(fromTop);
  if (fromBottom >= 0 && fromBottom < EDGE_ZONE) return speedAt(fromBottom);
  return 0;
}

function speedAt(distanceFromEdge: number): number {
  return Math.ceil((MAX_STEP * (EDGE_ZONE - distanceFromEdge)) / EDGE_ZONE);
}
