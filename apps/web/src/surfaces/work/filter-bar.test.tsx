import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BoardFilters } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../shell/toasts.tsx";
import { FilterBar } from "./filter-bar.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

function stubWidth(phone: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function render(
  filters: BoardFilters,
  onChange = vi.fn<(filters: BoardFilters, grouped?: boolean) => void>(),
): HTMLElement {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const page = document.createElement("div");
  document.body.append(page);
  act(() => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <FilterBar
            filters={filters}
            initiatives={[]}
            onChange={onChange}
            grouped={false}
            onGroupedChange={() => undefined}
            folding={undefined}
            countMatching={(chosen) => (chosen.priority === "high" ? 1 : 4)}
          />
        </ToastProvider>
      </QueryClientProvider>,
    );
  });
  return page;
}

function button(name: string, within: ParentNode = document): HTMLElement | undefined {
  return [...within.querySelectorAll<HTMLElement>("button")].find((each) =>
    each.textContent?.startsWith(name),
  );
}

describe("the board's filter bar", () => {
  beforeEach(() => vi.stubGlobal("fetch", () => Promise.resolve(Response.json([]))));
  afterEach(() => {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("shows every filter on the page of a wide screen, with no Filters button", () => {
    stubWidth(false);
    const page = render({});

    expect(page.querySelector('[role="group"][aria-label="Priority"]')).not.toBeNull();
    expect(page.querySelector('[role="group"][aria-label="Kind"]')).not.toBeNull();
    expect(button("Filters", page)).toBeUndefined();
  });

  it("keeps the search and a Filters button counting the other filters on a phone", () => {
    stubWidth(true);
    const page = render({ query: "login", priority: "high", blocked: true });

    expect(page.querySelectorAll('input[type="search"]')).toHaveLength(1);
    expect(page.querySelector('[role="group"][aria-label="Priority"]')).toBeNull();
    expect(button("Filters", page)?.querySelector("b")?.textContent).toBe("2");
  });

  it("opens a sheet with the filters, the matches, and Clear and Done at its foot", () => {
    stubWidth(true);
    const onChange = vi.fn<(filters: BoardFilters, grouped?: boolean) => void>();
    const page = render({ priority: "high" }, onChange);

    act(() => button("Filters", page)?.click());
    const sheet = document.querySelector('[role="dialog"]');

    expect(sheet?.querySelector("h2")?.textContent).toBe("Filter the board");
    expect(sheet?.textContent).toContain("1 Task match");
    expect(sheet?.querySelector('[role="group"][aria-label="Priority"]')).not.toBeNull();
    expect(sheet?.querySelector('[role="group"][aria-label="Layout"]')).not.toBeNull();
    expect(sheet?.querySelectorAll('input[type="search"]')).toHaveLength(0);
    act(() => button("Clear", sheet ?? document)?.click());
    expect(sheet?.textContent).toContain("4 Tasks match");
    // The choices apply as the sheet closes, in one change of the address.
    expect(onChange).not.toHaveBeenCalled();
    act(() => button("Done", sheet ?? document)?.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith({}, undefined);
  });

  it("applies Group by Initiative from the sheet with the filters as it closes", () => {
    stubWidth(true);
    const onChange = vi.fn<(filters: BoardFilters, grouped?: boolean) => void>();
    const page = render({}, onChange);

    act(() => button("Filters", page)?.click());
    const sheet = document.querySelector('[role="dialog"]');
    act(() => sheet?.querySelector<HTMLElement>('[role="switch"]')?.click());
    act(() => button("High", sheet ?? document)?.click());
    expect(onChange).not.toHaveBeenCalled();
    act(() => button("Done", sheet ?? document)?.click());

    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith({ priority: "high" }, true);
  });
});
