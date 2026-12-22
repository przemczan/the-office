import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RoleCardOptions, Route, Stage } from "@the-office/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../toasts.tsx";
import { ROUTE_DRAWINGS } from "./flow-routes/route-drawer.ts";
import { TaskFlowEditor } from "./task-flow-editor.tsx";
import { ROUTE_DRAWING_STORAGE_KEY } from "./use-route-drawing.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const script = (key: string, x: number, y: number, routes: readonly Route[]): Stage => ({
  kind: "script",
  key,
  name: key,
  optional: false,
  command: "test",
  position: { x, y },
  routes: [...routes],
});
const on = (to: string | null): Route => ({ to, condition: null });
const backWhenFailed = (to: string, limit: number): Route => ({
  to,
  condition: { combine: "all", tests: [{ is: "failed", kind: "stage", stage: null }] },
  limit,
});

/** A Pipeline whose route back from Tests can go over the cards or under them at the same length. */
const WITH_LINT_AND_RESOLVE: readonly Stage[] = [
  script("implement", 0, 0, [on("lint")]),
  script("lint", 308, 0, [backWhenFailed("implement", 2), on("review")]),
  script("review", 616, 0, [on("lint-after-review")]),
  script("lint-after-review", 924, 0, [backWhenFailed("review", 1), on("tests")]),
  script("resolve", 924, 170, [on("test-after-resolve")]),
  script("tests", 1232, 0, [backWhenFailed("review", 2), on("publish")]),
  script("test-after-resolve", 1232, 170, [backWhenFailed("resolve", 2), on("publish")]),
  script("publish", 1540, 0, [backWhenFailed("review", 1), backWhenFailed("resolve", 3), on(null)]),
];

/** The canvas's own size, which the viewport scales on the screen. */
const CANVAS = { width: 1200, height: 500 } as const;
/** A card's head and each of its route rows, in px, as flow-canvas.css lays them out. */
const CARD = { width: 232, head: 52.5, foot: 8, row: 24, rowHeight: 21, end: 44 } as const;
/** Where the canvas stands on the screen, off the pixel grid as a real page would put it. */
const SCREEN_ORIGIN = 13.37;

const roomOf = (canvas: Element | null, side: "top" | "left"): number =>
  canvas instanceof HTMLElement
    ? parseFloat(canvas.style.getPropertyValue(`--flow-room-${side}`)) || 0
    : 0;

/**
 * Has the boxes read as Chromium reads them under a fractional zoom: laid out on its 1/64 px grid,
 * scaled, and kept as 32-bit floats, so the same layout reads a hair differently wherever it stands.
 */
function readThroughZoom(zoom: number): void {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  const onScreen = (length: number): number =>
    Math.fround(SCREEN_ORIGIN + (Math.round(length * 64) / 64) * zoom);
  const sized = (length: number): number => Math.fround((Math.round(length * 64) / 64) * zoom);
  const rect = (x: number, y: number, width: number, height: number): DOMRect =>
    new DOMRect(onScreen(x), onScreen(y), sized(width), sized(height));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.matches(".flow-canvas")) return rect(0, 0, CANVAS.width, CANVAS.height);
    const canvas = this.closest(".flow-canvas");
    const card = this.closest<HTMLElement>("[data-flow-stage], [data-flow-end]");
    if (!card) return new DOMRect();
    // The room for the lines pads the canvas, so it moves every card.
    const left = roomOf(canvas, "left") + parseFloat(card.style.left || "0");
    const top = roomOf(canvas, "top") + parseFloat(card.style.top || "0");
    const rows = [...card.querySelectorAll("[data-flow-route-row]")];
    if (this.matches("[data-flow-route-row]"))
      return rect(
        left,
        top + CARD.head + CARD.row * rows.indexOf(this),
        CARD.width,
        CARD.rowHeight,
      );
    if (this.matches("[data-flow-end]")) return rect(left, top, CARD.end, CARD.end);
    return rect(left, top, CARD.width, CARD.head + CARD.foot + CARD.row * rows.length);
  });
  for (const name of ["clientWidth", "offsetWidth"] as const)
    vi.spyOn(HTMLElement.prototype, name, "get").mockReturnValue(CANVAS.width);
  for (const name of ["clientHeight", "offsetHeight"] as const)
    vi.spyOn(HTMLElement.prototype, name, "get").mockReturnValue(CANVAS.height);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.replaceChildren();
});

describe("the flow canvas under a fractional zoom", () => {
  // Zooms at which the room for the lines once moved the cards, the lines then went the other way
  // round, and the room changed back, without end (React error 185 on the Task page).
  const zooms = [0.32106, 0.50709, 0.8967, 0.97743];
  it.each(ROUTE_DRAWINGS.flatMap((drawing) => zooms.map((zoom) => [drawing, zoom] as const)))(
    "draws %s at %s once, the room for its lines settled",
    async (drawing, zoom) => {
      localStorage.setItem(ROUTE_DRAWING_STORAGE_KEY, drawing);
      readThroughZoom(zoom);
      const page = document.createElement("div");
      document.body.append(page);
      await act(async () => {
        createRoot(page).render(
          <QueryClientProvider client={new QueryClient()}>
            <ToastProvider>
              <TaskFlowEditor
                stages={WITH_LINT_AND_RESOLVE}
                onChange={() => undefined}
                started={new Map()}
                problems={[]}
                warnings={[]}
                roles={[]}
                duties={[]}
                options={{ knownRoles: [] } as unknown as RoleCardOptions}
                commands={{ kind: "library", projects: [] }}
              />
            </ToastProvider>
          </QueryClientProvider>,
        );
      });
      expect(page.querySelectorAll("[data-flow-stage]")).toHaveLength(WITH_LINT_AND_RESOLVE.length);
    },
  );
});
