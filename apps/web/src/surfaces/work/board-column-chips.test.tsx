import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ColumnChips, useChosenColumn } from "./board-column-chips.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const COLUMNS = [
  { key: "backlog", label: "Backlog", count: 3 },
  { key: "ready", label: "Ready", count: 0 },
  { key: "done", label: "Done", count: 7 },
];

let root: Root | undefined;
let scroller: HTMLDivElement;

function Chips(): ReactNode {
  const { chosen, choose } = useChosenColumn(scroller, COLUMNS.length);
  return <ColumnChips columns={COLUMNS} chosen={chosen} onChoose={choose} />;
}

function render(): HTMLElement {
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(<Chips />);
  });
  return page;
}

function tabs(page: HTMLElement): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>('[role="tab"]')];
}

describe("the board's column chips", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    scroller = document.createElement("div");
    Object.defineProperty(scroller, "clientWidth", { value: 390 });
    let left = 0;
    Object.defineProperty(scroller, "scrollLeft", {
      get: () => left,
      set: (value: number) => {
        left = value;
      },
    });
    scroller.scrollTo = vi.fn<() => void>() as unknown as typeof scroller.scrollTo;
    document.body.append(scroller);
  });
  afterEach(() => {
    act(() => root?.unmount());
    document.body.replaceChildren();
  });

  it("names each column with its count and marks the first as chosen", () => {
    const tabList = render().querySelector('[role="tablist"]');

    expect(tabList?.getAttribute("aria-label")).toBe("Board columns");
    const first = tabList?.querySelector('[role="tab"]');
    expect(first?.textContent).toBe("Backlog 3");
    expect(first?.querySelector("b")?.textContent).toBe("3");
    expect(first?.getAttribute("aria-selected")).toBe("true");
  });

  it("scrolls to a column on a press and keeps it for the session", () => {
    const page = render();

    act(() => tabs(page)[2]?.click());

    expect(scroller.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 780 }));
    expect(tabs(page)[2]?.getAttribute("aria-selected")).toBe("true");
    expect(window.sessionStorage.getItem("the-office.board-column")).toBe("2");
  });

  it("follows a swipe, but not the columns passed on the way to a pressed one", () => {
    const page = render();

    act(() => tabs(page)[2]?.click());
    scroller.scrollLeft = 390;
    act(() => scroller.dispatchEvent(new Event("scroll")));
    expect(tabs(page)[2]?.getAttribute("aria-selected")).toBe("true");

    act(() => scroller.dispatchEvent(new Event("scrollend")));
    expect(tabs(page)[1]?.getAttribute("aria-selected")).toBe("true");
  });

  it("shows the column left, on coming back", () => {
    window.sessionStorage.setItem("the-office.board-column", "1");

    render();

    expect(scroller.scrollTo).toHaveBeenCalledWith({ left: 390, behavior: "instant" });
  });
});
