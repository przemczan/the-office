// `Sheet` is the phone's window: it slides up from the bottom over a dimmed backdrop, closed by Escape,
// its X or a press on the backdrop, as a `Dialog` is, and by the same rules (overlays.tsx owns what
// is topmost and what counts as a press outside). While open it adds one history entry, so Back
// closes it (back-closes.tsx). Never put a `role="menu"` inside it: an open menu holds Escape back
// from every window.
import { useCallback, useEffect, useId, useRef, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../../design-system/components/core/Icon.jsx";
import { useBackCloses } from "./back-closes.tsx";
import { useCloseOnEscape, usePressOutside } from "./layer-close.ts";
import { useLeavingRef } from "./leave-animation.ts";
import { IconButton } from "./sized-controls.tsx";

export interface SheetProps {
  readonly open: boolean;
  /** Names the sheet. */
  readonly title: string;
  /** A line under the title. */
  readonly description?: string;
  readonly onClose: () => void;
  /**
   * Given as a function, it gets the user close, for a button inside that closes the sheet as its X
   * does, such as Done: on a phone it goes back, so Back afterwards leaves the page.
   */
  readonly children: ReactNode | ((close: () => void) => ReactNode);
}

/** Focus moves into the sheet as it opens and back to what had it as it closes. */
function useFocusInAndBack(open: boolean, frame: { readonly current: HTMLElement | null }): void {
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    frame.current?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [open, frame]);
}

/** A plain button row of a sheet's list: 48px high, so a thumb hits it. */
export function SheetAction({
  children,
  danger = false,
  disabled = false,
  pressed,
  onSelect,
}: {
  readonly children: ReactNode;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  /** For a row that turns something on and off in place: whether it is on. */
  readonly pressed?: boolean;
  readonly onSelect: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      className={danger ? "sheet-action danger" : "sheet-action"}
      disabled={disabled}
      aria-pressed={pressed}
      onClick={onSelect}
    >
      {children}
    </button>
  );
}

export function Sheet({ open, title, description, onClose, children }: SheetProps): ReactNode {
  const titleId = useId();
  const frame = useRef<HTMLElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const leavingBackdrop = useLeavingRef(backdrop);
  const closeByUser = useBackCloses(open, onClose);
  useCloseOnEscape(open, closeByUser, frame);
  useFocusInAndBack(open, frame);
  const backdropElement = useCallback(() => backdrop.current, []);
  const pressedOutside = usePressOutside(open, frame, backdropElement);
  if (!open) return null;
  const closeOnPressOutside = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && pressedOutside()) closeByUser();
  };
  return createPortal(
    <div ref={leavingBackdrop} className="sheet-backdrop" onClick={closeOnPressOutside}>
      <section
        ref={frame}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="sheet-frame"
      >
        <div className="sheet-grabber" aria-hidden="true" />
        <header className="sheet-head">
          <div className="sheet-heading">
            <h2 id={titleId}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <IconButton icon={<Icon name="x" />} label="Close (Esc)" onClick={closeByUser} />
        </header>
        <div className="sheet-body">
          {typeof children === "function" ? children(closeByUser) : children}
        </div>
      </section>
    </div>,
    document.body,
  );
}
