import { useEffect, useRef, type RefObject } from "react";

/**
 * Takes the focus to a window over the tool from its frame, which would keep Esc and what is typed,
 * and gives it back after. Never on a button, so a key meant for the tool presses none.
 */
export function useFocusFromTheTool(): RefObject<HTMLDivElement | null> {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    body.current?.focus({ preventScroll: true });
    return () => {
      const nowhere = document.activeElement === null || document.activeElement === document.body;
      if (nowhere && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);
  return body;
}
