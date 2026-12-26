// `Dialog` is the window of docs/spec/4.1-ui-rules.md#windows: four sizes and one frame, which a
// preview can maximize, closed by Escape, its X, its Close button or a press on its dimmed
// backdrop. A press outside is the one way to close it by accident, so a window holding unsaved
// input asks first, in a step over its bar. The design system's Drawer closes on any click on its
// backdrop, a drag from inside it included, so the wrapper takes that click over and closes it on a
// press outside as a window closes. design-system/ stays as it is, hence the wrapper rather than
// an edit there. The conversation's drawer on the Task and Initiative pages closes on a press
// outside too, built apart from these (apps/web/src/surfaces/work/conversation-drawer.tsx); the chat
// drawer has no backdrop and stays open beside the page. `Tooltip` is built here too (its press-to-open
// companion, `Popover`, in popover.tsx): the design system's sits inside its trigger, where anything
// clipping or stacking around it covers it. A popover's Esc goes first, as a menu's does. One press
// of Escape closes one thing: a menu first, then a window, then the side panel opened last (the chat
// drawer, the Needs you panel, the conversation's drawer), by the order in `openSidePanels`.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../../design-system/components/core/Icon.jsx";
import {
  Drawer as DesignSystemDrawer,
  type DrawerProps,
} from "../../../design-system/components/overlays/Drawer.jsx";
import { useBackCloses } from "./back-closes.tsx";
import { menuIsOpen, useCloseOnEscape, usePressOutside } from "./layer-close.ts";
import { useLeavingRef } from "./leave-animation.ts";
import { useNoHover, usePhone } from "./phone.ts";
import { Sheet, SheetAction } from "./sheet.tsx";
import { Button, IconButton } from "./sized-controls.tsx";
import {
  tooltipPlace,
  TOOLTIP_WINDOW_MARGIN_PX,
  type TooltipPlace,
  type TooltipSide,
} from "./tooltip-place.ts";

/** A step before an action, opened over the bar: its confirming action and Cancel replace the bar's actions. */
export interface DialogStep {
  readonly content: ReactNode;
  /** The step's confirming action; the frame adds Cancel after it. */
  readonly actions: ReactNode;
  readonly onCancel: () => void;
  /**
   * A step that takes the window's body and its bar rather than opening over the bar, such as a
   * picker opened from inside a window: its title and further actions show in the window's, and
   * Cancel takes Close's place, going back to what the window showed.
   */
  readonly takesWindow?: DialogWholeStep;
}

/** What a step that takes the whole window shows in the window's head and bar. */
export interface DialogWholeStep {
  readonly title: ReactNode;
  readonly moreActions?: readonly DialogMoreAction[];
  /** Whether the window keeps its height while the step's content changes, as `keepsHeight`. */
  readonly keepsHeight?: boolean;
  /** Whether cancelling the step loses what the user entered in it. */
  readonly unsavedChanges?: boolean;
}

/** One of a window's further actions. */
export interface DialogMoreAction {
  readonly label: string;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  /** Why it is disabled: its tooltip on a wide screen, a line under the sheet's title on a phone. */
  readonly disabledReason?: string;
  readonly onSelect: () => void;
}

interface DialogContentProps {
  readonly open?: boolean;
  /** What the window is: its title, or its badge and whose it is. */
  readonly title: ReactNode;
  readonly children?: ReactNode;
  /** The bar's actions, on the left: the main one first, a destructive one last. Close is added on the right. */
  readonly actions?: ReactNode;
  /**
   * Further actions of the bar, after `actions`: buttons beside them on a wide screen, and on a
   * phone one More actions button that opens a sheet of them, so the main action keeps the room.
   */
  readonly moreActions?: readonly DialogMoreAction[];
  /**
   * What stays in view between the body and the bar however far the body scrolls, such as a warning
   * to read before the actions.
   */
  readonly aboveBar?: ReactNode;
  /**
   * On a phone every one of `actions` and Close stand one under another across the width, for a
   * window where no choice may be harder to find than another.
   */
  readonly stacksBarOnPhone?: boolean;
  readonly step?: DialogStep;
  /**
   * Offers Maximize next to the X: the window fills the browser window, less a margin, until
   * Restore. Each opening starts at the window's own size.
   */
  readonly maximizable?: boolean;
  /**
   * Whether closing the window loses what the user entered, so a press outside asks first. Left
   * out, it is whether any field inside has had input since the window opened. A form that knows
   * its own state, or a choice made without a field, says it; a window whose fields only search or
   * filter says `false`.
   */
  readonly unsavedChanges?: boolean;
  readonly onClose: () => void;
}

/**
 * A confirmation (small), a form (medium), something to read or look at (large), or something to
 * look at closely, such as a preview (extra large).
 */
export type DialogSize = "small" | "medium" | "large" | "extra-large";

type DialogSizeProps =
  | { readonly size: "small"; readonly keepsHeight?: never }
  | {
      readonly size: "medium" | "large" | "extra-large";
      /**
       * For a window whose content changes as the user moves inside it, so it doesn't jump: 640px
       * high when medium, 86% of the browser window when large or extra large, less when the
       * browser is shorter.
       */
      readonly keepsHeight?: boolean;
    };

export type DialogProps = DialogContentProps & DialogSizeProps;

export function Drawer(props: DrawerProps): ReactNode {
  const { open = true, inline = false, onClose } = props;
  const frame = useRef<HTMLDivElement>(null);
  const closable = open && !inline && !!onClose;
  useCloseOnEscape(closable, onClose ?? closeNothing, frame, "side-panel");
  const backdrop = useCallback(() => frame.current?.firstElementChild ?? null, []);
  const pressedOutside = usePressOutside(closable, frame, backdrop);
  const leavingFrame = useLeavingRef(frame);
  // Its own Escape listens on `window`, as a menu's does, so a press meant for a menu reaches it too.
  const closeUnlessForAMenu = (): void => {
    if (!menuIsOpen()) onClose?.();
  };
  // Stopped before the design system's handler, which would close on any click landing on it.
  const closeOnPressOutside = (event: MouseEvent<HTMLDivElement>): void => {
    if (!closable || event.target !== backdrop()) return;
    event.stopPropagation();
    if (pressedOutside()) onClose?.();
  };
  // Mounted only while open, so it leaves with the panel and slides it out (leave-animation.ts).
  if (!open) return null;
  return (
    <div
      ref={leavingFrame}
      className="ui-drawer"
      style={{ display: "contents" }}
      onClickCapture={closeOnPressOutside}
    >
      <DesignSystemDrawer {...props} onClose={onClose && closeUnlessForAMenu} />
    </div>
  );
}

function closeNothing(): void {}

/** Why the disabled ones are, as a sheet's one line: a sheet's rows have no hover to say it. */
function disabledReasons(actions: readonly DialogMoreAction[]): string | undefined {
  const reasons = actions.flatMap(({ disabled, disabledReason }) =>
    disabled === true && disabledReason !== undefined ? [disabledReason] : [],
  );
  return reasons.length > 0 ? reasons.join(" ") : undefined;
}

export function Dialog({
  open = true,
  size,
  keepsHeight = false,
  title,
  children,
  actions,
  moreActions,
  aboveBar,
  stacksBarOnPhone = false,
  step,
  maximizable = false,
  unsavedChanges,
  onClose,
}: DialogProps): ReactNode {
  const titleId = useId();
  const frame = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const leavingBackdrop = useLeavingRef(backdrop);
  const [maximized, setMaximized] = useState(false);
  const [entered, setEntered] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [seeingMoreActions, setSeeingMoreActions] = useState(false);
  const phone = usePhone();
  // On a phone each of the window, its step and its confirmation adds a history entry, so Back
  // closes the topmost first.
  const closeByUser = useBackCloses(open, onClose);
  const cancelStepByUser = useBackCloses(open && step !== undefined, () => step?.onCancel());
  const cancelConfirmation = useCallback(() => setConfirmingClose(false), []);
  const cancelConfirmationByUser = useBackCloses(open && confirmingClose, cancelConfirmation);
  const wholeStep = step?.takesWindow;
  // Esc cancels the confirmation first, then goes back from a step that took the whole window, as
  // its Cancel does.
  useCloseOnEscape(
    open,
    confirmingClose ? cancelConfirmationByUser : wholeStep ? cancelStepByUser : closeByUser,
    frame,
  );
  const backdropElement = useCallback(() => backdrop.current, []);
  const pressedOutside = usePressOutside(open, frame, backdropElement);
  // A window kept mounted while closed opens again at its own size, with nothing entered.
  if (!open && (maximized || entered || confirmingClose)) {
    setMaximized(false);
    setEntered(false);
    setConfirmingClose(false);
  }
  if (!open) return null;
  const holdsUnsavedInput = (unsavedChanges ?? entered) || wholeStep?.unsavedChanges === true;
  const closeOnPressOutside = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget || !pressedOutside()) return;
    if (holdsUnsavedInput) setConfirmingClose(true);
    else closeByUser();
  };
  // In the capture phase, so a field that stops its events still counts; a picker portalled out of
  // the window still bubbles through it in React's tree. A step that took the whole window says for
  // itself what it holds, so typing there, such as a search, isn't the window's input.
  const noteInput = (): void => {
    if (!entered && !wholeStep) setEntered(true);
  };
  const closeStep: DialogStep | undefined = confirmingClose
    ? {
        content: (
          <>
            <strong>Close without saving?</strong> What you entered here will be lost.
          </>
        ),
        actions: (
          <Button variant="danger" onClick={onClose}>
            Close without saving
          </Button>
        ),
        onCancel: cancelConfirmationByUser,
      }
    : undefined;
  // A step's Cancel goes back too, so its entry never outlives it.
  const barStep =
    closeStep ?? (step && !step.takesWindow ? { ...step, onCancel: cancelStepByUser } : undefined);
  const shownMoreActions = wholeStep ? wholeStep.moreActions : moreActions;
  const isMaximized = maximizable && maximized;
  const frameClasses = ["dialog-frame", size];
  if (keepsHeight || wholeStep?.keepsHeight) frameClasses.push("keeps-height");
  if (isMaximized) frameClasses.push("maximized");
  if (barStep) frameClasses.push("has-step");
  if (stacksBarOnPhone) frameClasses.push("stacks-bar");
  // On the body, so a window opened from inside a card is over the whole page and takes none of the
  // card's styles.
  return createPortal(
    <div
      ref={leavingBackdrop}
      className={`dialog-backdrop${isMaximized ? " maximized" : ""}`}
      onClick={closeOnPressOutside}
    >
      <div
        ref={frame}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={frameClasses.join(" ")}
        onInputCapture={noteInput}
        onChangeCapture={noteInput}
      >
        <header className="dialog-head">
          <h2 id={titleId}>{wholeStep ? wholeStep.title : title}</h2>
          {maximizable && !phone && (
            <IconButton
              icon={<Icon name={isMaximized ? "minimize-2" : "maximize-2"} />}
              label={isMaximized ? "Restore" : "Maximize"}
              size="sm"
              onClick={() => setMaximized(!isMaximized)}
            />
          )}
          <IconButton
            icon={<Icon name="x" />}
            label="Close (Esc)"
            size="sm"
            onClick={closeByUser}
          />
        </header>
        {/* Kept while a step takes the window, so Cancel brings it back as it was. */}
        <div className="dialog-body" hidden={wholeStep !== undefined}>
          {children}
        </div>
        {wholeStep && <div className="dialog-body">{step?.content}</div>}
        {aboveBar && !wholeStep && <div className="dialog-above-bar">{aboveBar}</div>}
        {/* Kept while the confirmation is over it, so Cancel brings it back as it was. */}
        {step && !step.takesWindow && (
          <div className="dialog-step" hidden={confirmingClose}>
            {step.content}
          </div>
        )}
        {closeStep && <div className="dialog-step">{closeStep.content}</div>}
        <footer className="dialog-bar">
          {barStep ? (
            <>
              {barStep.actions}
              <Button variant="secondary" onClick={barStep.onCancel}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              {wholeStep ? step?.actions : actions}
              {shownMoreActions &&
                shownMoreActions.length > 0 &&
                (phone ? (
                  <IconButton
                    icon={<Icon name="ellipsis" />}
                    label="More actions"
                    variant="secondary"
                    onClick={() => setSeeingMoreActions(true)}
                  />
                ) : (
                  shownMoreActions.map(({ label, danger, disabled, disabledReason, onSelect }) => (
                    <Button
                      key={label}
                      variant={danger ? "danger" : "secondary"}
                      disabled={disabled}
                      title={disabled === true ? disabledReason : undefined}
                      onClick={onSelect}
                    >
                      {label}
                    </Button>
                  ))
                ))}
            </>
          )}
          <span className="dialog-bar-gap" />
          {/* The confirmation's own Cancel stands for the step's while it asks. */}
          {wholeStep ? (
            !closeStep && (
              <Button variant="secondary" onClick={cancelStepByUser}>
                Cancel
              </Button>
            )
          ) : (
            <Button variant="secondary" onClick={closeByUser}>
              Close
            </Button>
          )}
        </footer>
        {phone && shownMoreActions && (
          <Sheet
            open={seeingMoreActions}
            title="More actions"
            description={disabledReasons(shownMoreActions)}
            onClose={() => setSeeingMoreActions(false)}
          >
            {shownMoreActions.map(({ label, danger, disabled, onSelect }) => (
              <SheetAction
                key={label}
                danger={danger}
                disabled={disabled}
                onSelect={() => {
                  setSeeingMoreActions(false);
                  onSelect();
                }}
              >
                {label}
              </SheetAction>
            ))}
          </Sheet>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Where longer words wrap, so they read as a short paragraph rather than one long line. */
const TOOLTIP_READING_WIDTH_PX = 300;

export interface TooltipProps {
  readonly content: ReactNode;
  /** Where it prefers to sit; it takes the opposite side when only that has the room. */
  readonly side?: TooltipSide;
  readonly children: ReactNode;
  /** Holds it open or closed, whatever the pointer and focus do. */
  readonly open?: boolean;
  /** Makes the trigger a focus stop, for `children` that aren't one, such as an icon. */
  readonly focusable?: boolean;
}

/** Words on hover or focus of `children`, over everything, kept within the window. */
export function Tooltip({
  content,
  side = "top",
  children,
  open,
  focusable = false,
}: TooltipProps): ReactNode {
  const [pointedAt, setPointedAt] = useState(false);
  // Held as state, not a ref: a Tooltip mounted open runs its body's layout effect before a ref on
  // the trigger is attached, so the body waits for the trigger's element instead.
  const [trigger, setTrigger] = useState<HTMLSpanElement | null>(null);
  // Touch has no hover, and a press focuses what it presses, so a touch screen opens none: a mark's
  // words show in a `Popover` (`PlainMark`) and a disabled button's reason on a press.
  const noHover = useNoHover();
  const shown = open ?? (pointedAt && !noHover);
  useCloseOnTriggerMove(pointedAt, setPointedAt, trigger);
  return (
    <span
      ref={setTrigger}
      className="tooltip-trigger"
      tabIndex={focusable ? 0 : undefined}
      onMouseEnter={() => setPointedAt(true)}
      onMouseLeave={() => setPointedAt(false)}
      onFocus={() => setPointedAt(true)}
      onBlur={() => setPointedAt(false)}
    >
      {children}
      {shown && trigger !== null && <TooltipBody content={content} side={side} trigger={trigger} />}
    </span>
  );
}

/**
 * On the body and fixed, so nothing around the trigger clips it. It opens hidden, as where it goes
 * depends on its size.
 */
function TooltipBody({
  content,
  side,
  trigger,
}: {
  readonly content: ReactNode;
  readonly side: TooltipSide;
  readonly trigger: HTMLElement;
}): ReactNode {
  const body = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<TooltipPlace>();
  const placeIt = useCallback((): void => {
    const shown = body.current;
    if (shown === null) return;
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const size = shown.getBoundingClientRect();
    const next = tooltipPlace(trigger.getBoundingClientRect(), size, side, { width, height });
    // The same place keeps the same state, so placing on each render settles.
    setPlace((last) => (last?.left === next.left && last.top === next.top ? last : next));
  }, [side, trigger]);
  // On each render: a Tooltip held open moves with its trigger, as a chart's hovered point does.
  useLayoutEffect(placeIt);
  useLayoutEffect(() => {
    const shown = body.current;
    if (shown === null) return;
    // What it shows can change size while it is open, as a live token count does.
    const resizing = new ResizeObserver(placeIt);
    resizing.observe(shown);
    return () => resizing.disconnect();
  }, [placeIt]);
  return createPortal(
    <span
      ref={body}
      role="tooltip"
      className="tooltip"
      style={{
        ...(place ?? { visibility: "hidden" }),
        maxWidth: `min(${TOOLTIP_READING_WIDTH_PX}px, calc(100vw - ${2 * TOOLTIP_WINDOW_MARGIN_PX}px))`,
      }}
    >
      {content}
    </span>,
    document.body,
  );
}

/**
 * A tooltip doesn't follow its trigger, so it closes once the trigger moves: on a scroll of what
 * holds the trigger, a live log elsewhere on the page leaving it be, and when the window resizes.
 */
function useCloseOnTriggerMove(
  pointedAt: boolean,
  setPointedAt: (pointedAt: boolean) => void,
  trigger: HTMLElement | null,
): void {
  useEffect(() => {
    if (!pointedAt) return;
    const closeOnScroll = ({ target }: Event): void => {
      if (target instanceof Node && target.contains(trigger)) setPointedAt(false);
    };
    const closeOnResize = (): void => setPointedAt(false);
    // Scroll events don't bubble, so only the capture phase hears every scroller.
    window.addEventListener("scroll", closeOnScroll, { capture: true, passive: true });
    window.addEventListener("resize", closeOnResize);
    return () => {
      window.removeEventListener("scroll", closeOnScroll, { capture: true });
      window.removeEventListener("resize", closeOnResize);
    };
  }, [pointedAt, setPointedAt, trigger]);
}

export {
  isTopmost,
  useCloseOnEscape,
  useEscapeWaitsFor,
  usePressOutside,
  type EscapeLayer,
} from "./layer-close.ts";
