import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useMotionWhenSeen } from "./motion-when-seen.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const page = document.documentElement;
let root: Root;

function MotionWhenSeen(): null {
  useMotionWhenSeen();
  return null;
}

function showing(focused: boolean, visibility: DocumentVisibilityState = "visible"): void {
  vi.spyOn(document, "hasFocus").mockReturnValue(focused);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
}

function open(): void {
  act(() => root.render(<MotionWhenSeen />));
}

function tell(target: EventTarget, type: string): void {
  act(() => {
    target.dispatchEvent(new Event(type));
  });
}

beforeEach(() => {
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

it("pauses motion while the window isn't focused and resumes it on focus", () => {
  showing(true);
  open();
  expect(page.hasAttribute("data-motion")).toBe(false);

  showing(false);
  tell(window, "blur");
  expect(page.getAttribute("data-motion")).toBe("paused");

  showing(true);
  tell(window, "focus");
  expect(page.hasAttribute("data-motion")).toBe(false);
});

it("pauses motion while the tab is hidden", () => {
  showing(true);
  open();

  showing(true, "hidden");
  tell(document, "visibilitychange");
  expect(page.getAttribute("data-motion")).toBe("paused");

  showing(true);
  tell(document, "visibilitychange");
  expect(page.hasAttribute("data-motion")).toBe(false);
});

it("starts paused when the window opens unfocused, and leaves no mark behind", () => {
  showing(false);
  open();
  expect(page.getAttribute("data-motion")).toBe("paused");
  act(() => root.unmount());
  expect(page.hasAttribute("data-motion")).toBe(false);
  root = createRoot(document.createElement("div"));
});
