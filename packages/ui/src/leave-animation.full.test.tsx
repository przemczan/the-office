import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dialog, Drawer, Sheet } from "./index.ts";
import { LEAVING_CLASS, playLeaving } from "./leave-animation.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LEAVING_MS = 300;

let page: HTMLDivElement;
let root: Root;
let endAnimations: () => void;

/**
 * jsdom runs no animations: a copy with the `leaving` class gets one, which ends when the test
 * says, as a browser's would once its keyframes play.
 */
function animateLeaving(): void {
  let ended!: () => void;
  const finished = new Promise<void>((resolve) => (ended = resolve));
  endAnimations = ended;
  const animation = {
    finished,
    effect: { getComputedTiming: () => ({ endTime: LEAVING_MS }) },
  } as unknown as Animation;
  Element.prototype.getAnimations = function (this: Element): Animation[] {
    return this.classList.contains(LEAVING_CLASS) ? [animation] : [];
  };
}

function preferReducedMotion(): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(async () => {
  // Async, so a copy the unmount leaves is placed before it is cleared away.
  await act(async () => root.unmount());
  page.remove();
  for (const copy of leavingCopies()) copy.remove();
  // jsdom has no getAnimations of its own.
  delete (Element.prototype as Partial<Element>).getAnimations;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function show(element: ReactNode): Promise<void> {
  // Async, so the microtask that places a leaving copy has run when it returns.
  await act(async () => root.render(element));
}

function leavingCopies(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`.${LEAVING_CLASS}`)];
}

function aWindow(open: boolean): ReactNode {
  return (
    <Dialog open={open} size="small" title="Delete the Task?" onClose={() => {}}>
      <input aria-label="Reason" />
    </Dialog>
  );
}

describe("a window leaving", () => {
  it("leaves a copy that plays out of reach of the user and assistive technology, then goes", async () => {
    animateLeaving();
    await show(aWindow(true));
    await show(null);

    const [copy] = leavingCopies();
    expect(copy?.classList.contains("dialog-backdrop")).toBe(true);
    expect(copy?.parentElement).toBe(document.body);
    expect(copy?.hasAttribute("inert")).toBe(true);
    expect(copy?.getAttribute("aria-hidden")).toBe("true");
    expect(copy?.style.pointerEvents).toBe("none");
    expect(copy?.querySelector("[id]")).toBeNull();
    // The page's only window is gone; the copy is no window to anyone.
    expect(document.querySelectorAll("[role=dialog]:not([aria-hidden] *)")).toHaveLength(0);

    await act(async () => endAnimations());
    expect(leavingCopies()).toEqual([]);
  });

  it("plays as well when the window is closed but kept mounted", async () => {
    animateLeaving();
    await show(aWindow(true));
    await show(aWindow(false));

    expect(leavingCopies()).toHaveLength(1);
  });

  it("keeps what was typed into the window's fields", async () => {
    animateLeaving();
    await show(aWindow(true));
    const reason = document.querySelector<HTMLInputElement>("input[aria-label=Reason]");
    if (reason) reason.value = "A duplicate";
    await show(null);

    expect(leavingCopies()[0]?.querySelector("input")?.value).toBe("A duplicate");
  });

  it("is removed after its timing even when the animation never reports its end", async () => {
    animateLeaving();
    await show(aWindow(true));
    vi.useFakeTimers();
    await show(null);
    expect(leavingCopies()).toHaveLength(1);

    vi.advanceTimersByTime(LEAVING_MS);
    expect(leavingCopies()).toEqual([]);
  });

  it("plays out its leaving animation alongside an endless one inside it, such as a spinner", async () => {
    animateLeaving();
    const leaving = Element.prototype.getAnimations;
    const endless = {
      finished: new Promise<void>(() => {}),
      effect: { getComputedTiming: () => ({ endTime: Infinity }) },
    } as unknown as Animation;
    Element.prototype.getAnimations = function (this: Element): Animation[] {
      return [...leaving.call(this), endless];
    };
    await show(aWindow(true));
    vi.useFakeTimers();
    await show(null);

    vi.advanceTimersByTime(LEAVING_MS - 1);
    expect(leavingCopies()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(leavingCopies()).toEqual([]);
  });

  it("goes at once under reduced motion", async () => {
    animateLeaving();
    preferReducedMotion();
    await show(aWindow(true));
    await show(null);

    expect(leavingCopies()).toEqual([]);
  });

  it("goes at once where the browser runs no animations", async () => {
    await show(aWindow(true));
    await show(null);

    expect(leavingCopies()).toEqual([]);
  });

  it("leaves no copy as StrictMode mounts it twice", async () => {
    animateLeaving();
    await show(<StrictMode>{aWindow(true)}</StrictMode>);

    expect(leavingCopies()).toEqual([]);
  });
});

describe("a drawer and a sheet leaving", () => {
  it("slides a side panel out from where it was", async () => {
    animateLeaving();
    await show(
      <Drawer title="Activity" onClose={() => {}}>
        Today
      </Drawer>,
    );
    await show(null);

    const [copy] = leavingCopies();
    expect(copy?.classList.contains("ui-drawer")).toBe(true);
    expect(copy?.parentElement).toBe(page);
  });

  it("slides a sheet out", async () => {
    animateLeaving();
    await show(
      <Sheet open title="More actions" onClose={() => {}}>
        Archive
      </Sheet>,
    );
    await show(
      <Sheet open={false} title="More actions" onClose={() => {}}>
        Archive
      </Sheet>,
    );

    expect(leavingCopies()[0]?.classList.contains("sheet-backdrop")).toBe(true);
  });
});

describe("playLeaving", () => {
  it("pins an element that sat in the page's flow where it was, so the page closes up at once", async () => {
    animateLeaving();
    const panel = document.createElement("aside");
    page.append(panel);
    playLeaving(panel);
    panel.remove();
    await Promise.resolve();

    const [copy] = leavingCopies();
    expect(copy?.style.position).toBe("fixed");
    expect(copy?.parentElement).toBe(page);
  });

  it("pins it where it was even while its own entry animation moves it aside", async () => {
    animateLeaving();
    const width = 360;
    // jsdom has no layout: the panel sits at (900, 40), and a copy that is pinned lands where its
    // `left` and `top` say, one width to the right while its entry slide still transforms it.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.style.position !== "fixed") return new DOMRect(900, 40, width, 600);
      const slidIn = this.style.transform !== "none" || this.style.animation !== "none";
      const left = Number.parseFloat(this.style.left) + (slidIn ? width : 0);
      return new DOMRect(left, Number.parseFloat(this.style.top), width, 600);
    });
    const panel = document.createElement("aside");
    page.append(panel);
    playLeaving(panel);
    panel.remove();
    await Promise.resolve();

    const [copy] = leavingCopies();
    expect(copy?.style.left).toBe("900px");
    expect(copy?.style.top).toBe("40px");
    expect(copy?.style.transform).toBe("");
    expect(copy?.style.animation).toBe("");
  });

  it("leaves no copy of an element still on the page", async () => {
    animateLeaving();
    const panel = document.createElement("aside");
    page.append(panel);
    playLeaving(panel);
    await Promise.resolve();

    expect(leavingCopies()).toEqual([]);
  });
});
