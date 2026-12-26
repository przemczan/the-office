import { useLayoutEffect, useState } from "react";

const HELD_MS = 500;
/** The keys that press a button or close a window. */
const PRESSING_KEYS = new Set(["Enter", " ", "Escape"]);

/**
 * Keeps every press from the page for the first half second a window shows, its Close, Esc and a
 * press outside included, so one meant for what was there before never lands on it. A press begun in
 * that time is dropped even when it ends after. Gives whether presses count now.
 */
export function useHoldPresses(): boolean {
  const [taken, setTaken] = useState(false);
  useLayoutEffect(() => {
    let holding = true;
    let begunWhileHeld = false;
    let timer: number | undefined;
    // From its first frame drawn: a page that was busy or hidden till then hadn't shown it yet.
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        holding = false;
        setTaken(true);
      }, HELD_MS);
    });
    const drop = (event: Event): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const begin = (event: Event): void => {
      begunWhileHeld = holding;
      if (holding && event instanceof KeyboardEvent && PRESSING_KEYS.has(event.key)) drop(event);
    };
    const press = (event: Event): void => {
      if (holding || begunWhileHeld) drop(event);
    };
    window.addEventListener("pointerdown", begin, { capture: true });
    window.addEventListener("keydown", begin, { capture: true });
    window.addEventListener("click", press, { capture: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", begin, { capture: true });
      window.removeEventListener("keydown", begin, { capture: true });
      window.removeEventListener("click", press, { capture: true });
    };
  }, []);
  return taken;
}
