import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hideKeyboardOnPress, useOnScreenKeyboard } from "./on-screen-keyboard.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let page: HTMLElement | undefined;

function Page(): ReactNode {
  useOnScreenKeyboard();
  return (
    <>
      <textarea aria-label="Message" />
      <input type="checkbox" aria-label="Tick" />
    </>
  );
}

function stubWidth(phone: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** A visual viewport the keyboard shrinks: `height` is what is left above it. */
function stubVisualViewport(): { shrinkTo: (height: number) => void } {
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("innerHeight", 800);
  return {
    shrinkTo: (height) => {
      viewport.height = height;
      viewport.dispatchEvent(new Event("resize"));
    },
  };
}

function field(label: string): HTMLElement {
  const found = page?.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (!found) throw new Error(`No ${label} field`);
  return found;
}

function render(): void {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  act(() => root?.render(<Page />));
}

beforeEach(() => {
  document.documentElement.removeAttribute("data-keyboard");
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  page?.remove();
  vi.unstubAllGlobals();
});

describe("the on-screen keyboard signal", () => {
  it("sets data-keyboard while a text field has focus on a phone, and clears it on blur", () => {
    stubWidth(true);
    stubVisualViewport();
    render();

    act(() => field("Message").focus());
    expect(document.documentElement.getAttribute("data-keyboard")).toBe("open");

    act(() => field("Message").blur());
    expect(document.documentElement.hasAttribute("data-keyboard")).toBe(false);
    expect(document.documentElement.style.getPropertyValue("--keyboard-inset")).toBe("");
  });

  it("is not set by a field that takes no text", () => {
    stubWidth(true);
    stubVisualViewport();
    render();

    act(() => field("Tick").focus());

    expect(document.documentElement.hasAttribute("data-keyboard")).toBe(false);
  });

  it("is not set when the window is wide", () => {
    stubWidth(false);
    stubVisualViewport();
    render();

    act(() => field("Message").focus());

    expect(document.documentElement.hasAttribute("data-keyboard")).toBe(false);
  });

  it("follows the visual viewport into --keyboard-inset", () => {
    stubWidth(true);
    const keyboard = stubVisualViewport();
    render();
    act(() => field("Message").focus());

    act(() => keyboard.shrinkTo(500));

    expect(document.documentElement.style.getPropertyValue("--keyboard-inset")).toBe(`${300}px`);
  });
});

/** A log holding a field of its own, and the message box below it. */
function logAndBox(): { log: HTMLElement; inLog: HTMLTextAreaElement; box: HTMLTextAreaElement } {
  const log = document.createElement("div");
  const inLog = document.createElement("textarea");
  const box = document.createElement("textarea");
  log.append(inLog);
  document.body.append(log, box);
  return { log, inLog, box };
}

describe("a press on the log", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("takes the focus from the message box, which hides the keyboard", () => {
    const { log, box } = logAndBox();
    box.focus();

    hideKeyboardOnPress({ currentTarget: log });

    expect(document.activeElement).not.toBe(box);
  });

  it("leaves a field in the log itself, which the press just focused", () => {
    const { log, inLog } = logAndBox();
    inLog.focus();

    hideKeyboardOnPress({ currentTarget: log });

    expect(document.activeElement).toBe(inLog);
  });
});
