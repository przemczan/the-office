// What a window, a sheet or a side panel closes on: Escape, which closes only the topmost thing, and
// a press outside. overlays.tsx owns the windows built on it, sheet.tsx the phone's.
import { useEffect, useRef, type RefObject } from "react";

/** What Escape closes: a window closes before any side panel, whichever opened first. */
export type EscapeLayer = "window" | "side-panel";

/** The side panels open now, the one opened last at the end. */
const openSidePanels: RefObject<HTMLElement | null>[] = [];
/** The menus open that aren't the design system's, which `[role="menu"]` finds. */
let escapeWaitsFor = 0;

/** Windows are on the body, so what opened over another comes later in the document. */
function topmostWindow(): Element | undefined {
  const opened = [...document.querySelectorAll('[aria-modal="true"]')];
  const windows = opened.filter(
    (element) => !openSidePanels.some(({ current }) => current?.contains(element)),
  );
  return windows.at(-1);
}

/** A menu listens on `window`, which is why Escape must get there untouched while one is open. */
export function menuIsOpen(): boolean {
  return escapeWaitsFor > 0 || document.querySelector('[role="menu"]') !== null;
}

/** Whether nothing is open over this part of the page. */
export function isTopmost(element: Element | null): boolean {
  if (element === null || menuIsOpen()) return false;
  const topmost = topmostWindow() ?? openSidePanels.at(-1)?.current;
  return topmost === undefined || topmost === null || topmost.contains(element);
}

/** For a menu or a picker that closes itself on Escape on `window`: while `open`, it goes first. */
export function useEscapeWaitsFor(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    escapeWaitsFor += 1;
    return () => {
      escapeWaitsFor -= 1;
    };
  }, [open]);
}

/**
 * Escape closes `element`, a window or a side panel, unless something is over it, which closes
 * alone: one press closes only the topmost thing.
 */
export function useCloseOnEscape(
  open: boolean,
  onClose: () => void,
  element: RefObject<HTMLElement | null>,
  layer: EscapeLayer = "window",
): void {
  // Read in the capture phase, before any window handles the key: the browser lets React commit
  // between two listeners, so the window over this one can be gone by the time this one's turn
  // comes, and which turn comes first changes with every re-render, as `onClose` does.
  const topmostAtKeyPress = useRef(false);
  useEffect(() => {
    if (!open || layer !== "side-panel") return;
    openSidePanels.push(element);
    return () => {
      openSidePanels.splice(openSidePanels.indexOf(element), 1);
    };
  }, [open, element, layer]);
  useEffect(() => {
    if (!open) return;
    const noteWhetherTopmost = (): void => {
      topmostAtKeyPress.current = isTopmost(element.current);
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || !topmostAtKeyPress.current) return;
      // Kept from `window`, where the design system's Drawer listens for Escape with no idea of
      // what is over it. A field's own Escape, as the mention picker's, comes before `document`.
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", noteWhetherTopmost, { capture: true });
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", noteWhetherTopmost, { capture: true });
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, onClose, element]);
}

interface BackdropPress {
  startedOnBackdrop: boolean;
  endedOnBackdrop: boolean;
}

/**
 * Whether the click now landing on the backdrop of `element`, a window or a side panel, was a
 * press outside it: one that started and ended on the backdrop while nothing was open over it. A
 * drag from inside lets go on the backdrop, and its click lands there too; a press closing a menu
 * or a popover inside closes only that.
 */
export function usePressOutside(
  open: boolean,
  element: RefObject<HTMLElement | null>,
  backdrop: () => Element | null,
): () => boolean {
  const press = useRef<BackdropPress>({ startedOnBackdrop: false, endedOnBackdrop: false });
  useEffect(() => {
    if (!open) return;
    // In the capture phase on `window`, before a popover closes on the same press, as Escape's
    // topmost check is read before a menu closes.
    const noteStart = ({ target }: PointerEvent): void => {
      press.current = {
        startedOnBackdrop: target === backdrop() && isTopmost(element.current),
        endedOnBackdrop: false,
      };
    };
    const noteEnd = ({ target }: PointerEvent): void => {
      press.current.endedOnBackdrop = target === backdrop();
    };
    window.addEventListener("pointerdown", noteStart, { capture: true });
    window.addEventListener("pointerup", noteEnd, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", noteStart, { capture: true });
      window.removeEventListener("pointerup", noteEnd, { capture: true });
    };
  }, [open, element, backdrop]);
  return () => {
    const { startedOnBackdrop, endedOnBackdrop } = press.current;
    press.current = { startedOnBackdrop: false, endedOnBackdrop: false };
    return startedOnBackdrop && endedOnBackdrop;
  };
}
