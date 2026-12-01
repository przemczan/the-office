import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { columnAt } from "./board-columns.ts";

/** Kept for the tab's session, never in the address: Back never steps through columns. */
const CHOSEN_COLUMN_KEY = "the-office.board-column";

/** How long a press on a chip waits for `scrollend`, in browsers that send none. */
const SCROLL_LOCK_FALLBACK_MS = 800;

export interface ColumnChip {
  readonly key: string;
  readonly label: string;
  readonly count: number;
}

function storedColumn(count: number): number {
  const stored = Number(window.sessionStorage.getItem(CHOSEN_COLUMN_KEY));
  return Number.isInteger(stored) && stored >= 0 && stored < count ? stored : 0;
}

/**
 * The column a phone shows, among `count` laid side by side in `scroller`, one `clientWidth` each
 * and snapping to it; no `scroller` (not a phone) follows nothing. It follows the scroll, as a swipe moves it; `choose` scrolls to a column and
 * holds the choice until the scroll ends, so the columns passed on the way aren't chosen.
 */
export function useChosenColumn(
  scroller: HTMLElement | null,
  count: number,
): { readonly chosen: number; readonly choose: (index: number) => void } {
  const [chosen, setChosen] = useState(() => storedColumn(count));
  const locked = useRef(false);
  const unlockTimer = useRef<number>(undefined);

  const settle = useCallback((index: number): void => {
    setChosen(index);
    window.sessionStorage.setItem(CHOSEN_COLUMN_KEY, String(index));
  }, []);

  // Back from a Task shows the column left, before the first paint.
  useLayoutEffect(() => {
    // What the session kept is what was chosen last.
    scroller?.scrollTo({ left: storedColumn(count) * scroller.clientWidth, behavior: "instant" });
  }, [scroller, count]);

  useEffect(() => {
    const element = scroller;
    if (!element) return;
    const follow = (): void => {
      if (!locked.current) settle(columnAt(element.scrollLeft, element.clientWidth, count));
    };
    const unlock = (): void => {
      locked.current = false;
      follow();
    };
    element.addEventListener("scroll", follow, { passive: true });
    element.addEventListener("scrollend", unlock);
    return () => {
      element.removeEventListener("scroll", follow);
      element.removeEventListener("scrollend", unlock);
      window.clearTimeout(unlockTimer.current);
    };
  }, [scroller, count, settle]);

  const choose = (index: number): void => {
    const element = scroller;
    settle(index);
    if (!element) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    locked.current = true;
    window.clearTimeout(unlockTimer.current);
    unlockTimer.current = window.setTimeout(() => {
      locked.current = false;
    }, SCROLL_LOCK_FALLBACK_MS);
    element.scrollTo({ left: index * element.clientWidth, behavior: smooth ? "smooth" : "auto" });
  };

  return { chosen, choose };
}

/** The chosen chip, as it takes the choice, scrolls into view in its row. */
function showInRow(chip: HTMLButtonElement | null): void {
  chip?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

/**
 * A phone's way between the board's columns (docs/design/mobile-view.html): a sticky row of chips,
 * each a column's label and count, the chosen one marked. The chosen chip scrolls into its row.
 * `children` stick below the chips, such as Reorder's bar.
 */
export function ColumnChips({
  columns,
  chosen,
  onChoose,
  children,
}: {
  readonly columns: readonly ColumnChip[];
  readonly chosen: number;
  readonly onChoose: (index: number) => void;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <div className="board-column-head">
      <div className="board-column-chips" role="tablist" aria-label="Board columns">
        {columns.map((column, index) => (
          <button
            key={column.key}
            ref={index === chosen ? showInRow : undefined}
            type="button"
            role="tab"
            className="board-column-chip"
            aria-selected={index === chosen}
            onClick={() => onChoose(index)}
          >
            {column.label} <b>{column.count}</b>
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
