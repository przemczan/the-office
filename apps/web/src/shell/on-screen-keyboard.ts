import { usePhone } from "@the-office/ui";
import { useEffect, type FocusEvent as ReactFocusEvent } from "react";
import "./on-screen-keyboard.css";

/** Set on `<html>` while a text field has focus on a phone, which is when the keyboard is up. */
export const KEYBOARD_ATTRIBUTE = "data-keyboard";
/** What the keyboard covers of the layout viewport: iOS leaves that viewport as it was. */
const KEYBOARD_INSET_PROPERTY = "--keyboard-inset";

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function takesText(element: EventTarget | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element instanceof HTMLTextAreaElement) return !element.readOnly;
  if (element instanceof HTMLInputElement) {
    return !element.readOnly && !NON_TEXT_INPUT_TYPES.has(element.type);
  }
  return element.isContentEditable;
}

function keyboardInset(): number {
  const viewport = window.visualViewport;
  if (!viewport) return 0;
  return Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
}

/**
 * On a phone, tells the page the on-screen keyboard is up: `data-keyboard="open"` on `<html>` while
 * a text field has focus, and `--keyboard-inset` as the height the keyboard covers. The tab bar and
 * the Conversation button hide on it (on-screen-keyboard.css), and anything fixed to the bottom
 * ends at the inset. Call it once, from the shell.
 */
export function useOnScreenKeyboard(): void {
  const phone = usePhone();
  useEffect(() => {
    if (!phone) return;
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const showInset = (): void => {
      root.style.setProperty(KEYBOARD_INSET_PROPERTY, `${keyboardInset()}px`);
    };
    const show = (open: boolean): void => {
      if (open) {
        root.setAttribute(KEYBOARD_ATTRIBUTE, "open");
        showInset();
      } else {
        root.removeAttribute(KEYBOARD_ATTRIBUTE);
        root.style.removeProperty(KEYBOARD_INSET_PROPERTY);
      }
    };
    const onFocusIn = (event: FocusEvent): void => show(takesText(event.target));
    const onFocusOut = (event: FocusEvent): void => {
      // Moving between two fields keeps the keyboard up.
      if (!takesText(event.relatedTarget)) show(false);
    };
    const onViewportChange = (): void => {
      if (root.hasAttribute(KEYBOARD_ATTRIBUTE)) showInset();
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    viewport?.addEventListener("resize", onViewportChange);
    viewport?.addEventListener("scroll", onViewportChange);
    show(takesText(document.activeElement));
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      viewport?.removeEventListener("resize", onViewportChange);
      viewport?.removeEventListener("scroll", onViewportChange);
      show(false);
    };
  }, [phone]);
}

/** How long to wait for the keyboard to resize the viewport before the box is scrolled to anyway. */
const KEYBOARD_RISE_WAIT_MS = 400;

/**
 * For a message box on a phone: once the keyboard has resized the viewport after a focus, scrolls
 * the box into view so it isn't left under the keyboard. `onFocus` goes on the box's wrapper.
 */
export function useKeptInViewOnFocus(): {
  readonly onFocus: (event: ReactFocusEvent<HTMLElement>) => void;
} {
  const phone = usePhone();
  return {
    onFocus: (event) => {
      const box = event.currentTarget;
      const viewport = window.visualViewport;
      if (!phone || !viewport) return;
      const scroll = (): void => {
        viewport.removeEventListener("resize", scroll);
        window.clearTimeout(fallback);
        box.scrollIntoView({ block: "nearest" });
      };
      const fallback = window.setTimeout(scroll, KEYBOARD_RISE_WAIT_MS);
      viewport.addEventListener("resize", scroll);
    },
  };
}

/**
 * On a phone, a press on the log hides the keyboard: the text box in focus gives it up. A field in
 * the log itself, as a Decision's answer, keeps it: the press that focused it is this same click.
 */
export function hideKeyboardOnPress(event: { readonly currentTarget: Element }): void {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || event.currentTarget.contains(focused)) return;
  if (takesText(focused)) focused.blur();
}
