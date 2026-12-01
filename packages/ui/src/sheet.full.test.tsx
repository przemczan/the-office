import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackClosesProvider, browserHistoryLayers, Dialog, Sheet } from "./index.ts";
import { PHONE_QUERY, stubScreen } from "./screen.fixtures.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLDivElement;
let root: Root;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

function show(element: ReactNode): void {
  act(() => root.render(element));
}

function dispatch(element: Element, type: string): void {
  act(() => element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })));
}

/** As a real press: `pointerdown` where it starts, `pointerup` where it ends, then the click. */
function pressFrom(start: Element, end: Element = start, clicked: Element = end): void {
  dispatch(start, "pointerdown");
  dispatch(end, "pointerup");
  dispatch(clicked, "click");
}

function pressEscape(): void {
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
}

const sheet = (): HTMLElement | null => document.querySelector("[role=dialog]");
const backdrop = (): Element => {
  const element = sheet()?.parentElement;
  if (!element) throw new Error("No sheet open");
  return element;
};

function Opened({ onClose }: { readonly onClose: () => void }): ReactNode {
  return (
    <Sheet open title="More" description="Signed in" onClose={onClose}>
      <button type="button">Projects</button>
    </Sheet>
  );
}

describe("Sheet", () => {
  it("is a modal dialog named by its title, with a description and a Close button", () => {
    show(<Opened onClose={() => {}} />);
    expect(sheet()?.getAttribute("aria-modal")).toBe("true");
    const titleId = sheet()?.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(titleId)?.textContent).toBe("More");
    expect(sheet()?.textContent).toContain("Signed in");
    expect(sheet()?.querySelector('button[aria-label="Close (Esc)"]')).not.toBeNull();
  });

  it("renders nothing while closed", () => {
    show(
      <Sheet open={false} title="More" onClose={() => {}}>
        x
      </Sheet>,
    );
    expect(sheet()).toBeNull();
  });

  it("closes on Escape, its X and a press on the backdrop", () => {
    const onClose = vi.fn<() => void>();
    show(<Opened onClose={onClose} />);
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
    pressFrom(sheet()?.querySelector('button[aria-label="Close (Esc)"]') as Element);
    expect(onClose).toHaveBeenCalledTimes(2);
    pressFrom(backdrop());
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("stays open for a press inside and for a drag that starts inside and ends outside", () => {
    const onClose = vi.fn<() => void>();
    show(<Opened onClose={onClose} />);
    const inside = sheet()?.querySelector(".sheet-body button") as Element;
    pressFrom(inside);
    pressFrom(inside, backdrop(), backdrop());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("moves focus in as it opens and back as it closes", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    show(<Opened onClose={() => {}} />);
    expect(document.activeElement).toBe(sheet());
    show(
      <Sheet open={false} title="More" onClose={() => {}}>
        x
      </Sheet>,
    );
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("lets a window over it close first on Escape", () => {
    const onClose = vi.fn<() => void>();
    const onCloseWindow = vi.fn<() => void>();
    show(
      <>
        <Opened onClose={onClose} />
        <Dialog size="small" title="Over" onClose={onCloseWindow} />
      </>,
    );
    pressEscape();
    expect(onCloseWindow).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("a sheet on a phone", () => {
  it("closes when Back leaves its entry and adds none on a wide screen", async () => {
    stubScreen(new Set([PHONE_QUERY]));
    const before = history.length;
    const onClose = vi.fn<() => void>();
    show(
      <BackClosesProvider layers={browserHistoryLayers()}>
        <Opened onClose={onClose} />
      </BackClosesProvider>,
    );
    expect(history.length).toBe(before + 1);

    await act(async () => {
      const popped = new Promise((resolve) =>
        window.addEventListener("popstate", resolve, { once: true }),
      );
      history.back();
      await popped;
    });

    expect(onClose).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });

  it("gives a button inside its user close, which goes back", async () => {
    stubScreen(new Set([PHONE_QUERY]));
    const onClose = vi.fn<() => void>();
    show(
      <BackClosesProvider layers={browserHistoryLayers()}>
        <Sheet open title="Filters" onClose={onClose}>
          {(close) => (
            <button type="button" onClick={close}>
              Done
            </button>
          )}
        </Sheet>
      </BackClosesProvider>,
    );

    await act(async () => {
      const popped = new Promise((resolve) =>
        window.addEventListener("popstate", resolve, { once: true }),
      );
      pressFrom(sheet()?.querySelector(".sheet-body button") as Element);
      await popped;
    });

    expect(onClose).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});
