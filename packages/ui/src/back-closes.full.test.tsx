import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BackClosesProvider,
  browserHistoryLayers,
  useBackCloses,
  type BackLayers,
} from "./back-closes.tsx";
import { PHONE_QUERY, stubScreen } from "./screen.fixtures.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubScreen(new Set([PHONE_QUERY]));
  history.replaceState({ router: "kept" }, "", "/page");
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
});

/** A layer opened by a button, closed by its own × (a user close) or by Submit (the parent's). */
function Layer(): ReactNode {
  const [open, setOpen] = useState(false);
  const closeByUser = useBackCloses(open, () => setOpen(false));
  return (
    <>
      <button onClick={() => setOpen(true)}>open</button>
      {open && (
        <>
          <button onClick={closeByUser}>x</button>
          <button onClick={() => setOpen(false)}>submit</button>
        </>
      )}
    </>
  );
}

function Hosted({ layers = browserHistoryLayers() }: { readonly layers?: BackLayers }): ReactNode {
  return (
    <BackClosesProvider layers={layers}>
      <Layer />
    </BackClosesProvider>
  );
}

const button = (name: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll("button")].find((each) => each.textContent === name);
  if (!found) throw new Error(`No ${name} button`);
  return found;
};
const isOpen = (): boolean =>
  [...document.querySelectorAll("button")].some((each) => each.textContent === "x");

function press(name: string): void {
  act(() => button(name).click());
}

/** What the browser does apart from the page: it ends in a popstate. */
async function popped(leave: () => void): Promise<void> {
  await act(async () => {
    const arrived = new Promise((resolve) =>
      window.addEventListener("popstate", resolve, { once: true }),
    );
    leave();
    await arrived;
  });
}

describe("useBackCloses on a phone", () => {
  it("adds one history entry while open, keeping the state the router put there", () => {
    const before = history.length;
    act(() => root.render(<Hosted />));

    press("open");

    expect(history.length).toBe(before + 1);
    expect(history.state).toMatchObject({ router: "kept" });
  });

  it("closes when Back leaves its entry", async () => {
    act(() => root.render(<Hosted />));
    press("open");

    await popped(() => history.back());

    expect(isOpen()).toBe(false);
  });

  it("goes back when the user closes it, so no entry is left to reopen it", async () => {
    act(() => root.render(<Hosted />));
    press("open");

    await popped(() => press("x"));

    expect(isOpen()).toBe(false);
    expect(history.state).toEqual({ router: "kept" });
  });

  it("never goes back when its parent closes it, only clearing its mark", () => {
    act(() => root.render(<Hosted />));
    press("open");
    const entriesOpen = history.length;

    press("submit");

    expect(isOpen()).toBe(false);
    expect(history.length).toBe(entriesOpen);
    expect(history.state).toMatchObject({ router: "kept", officeLayers: [], officeLayerDepth: 1 });
  });

  it("lets a navigation the router queued land first when its parent closes it", () => {
    let queued: (() => void) | undefined;
    const flushPending = (): void => {
      queued?.();
      queued = undefined;
    };
    act(() => root.render(<Hosted layers={browserHistoryLayers(flushPending)} />));
    press("open");
    // As a link in the window does: it closes the window, and the router writes the page later.
    queued = () => history.pushState({ router: "next" }, "", "/next");

    press("submit");

    expect(location.pathname).toBe("/next");
    expect(history.state).toEqual({ router: "next" });
  });

  it("stays open through a replace of the address", () => {
    act(() => root.render(<Hosted />));
    press("open");

    history.replaceState(history.state, "", "/page?filter=1");

    expect(isOpen()).toBe(true);
  });
});

describe("useBackCloses off a phone", () => {
  it("adds no entry", () => {
    vi.restoreAllMocks();
    stubScreen(new Set());
    const before = history.length;
    act(() => root.render(<Hosted />));

    press("open");

    expect(history.length).toBe(before);
  });
});
