import { useLayoutEffect, useState, type RefObject } from "react";

/** The width a chart is laid for until it is measured, and where nothing is laid out. */
const UNMEASURED_WIDTH_PX = 720;

/** The element's width now, so a chart can lay itself out for it. */
export function useWidthOf(element: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const measured = element.current;
    if (measured === null || typeof ResizeObserver === "undefined") return;
    // It reports once on being observed, before the first paint.
    const resizing = new ResizeObserver(() => setWidth(measured.clientWidth));
    resizing.observe(measured);
    return () => resizing.disconnect();
  }, [element]);
  return width === 0 ? UNMEASURED_WIDTH_PX : width;
}
