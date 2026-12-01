import { describe, expect, it } from "vitest";
import { scrollStep } from "./use-drag-edge-scroll.ts";

const view = { top: 0, bottom: 800 };

describe("scrollStep", () => {
  it("scrolls up near the top edge and down near the bottom edge", () => {
    expect(scrollStep(10, view)).toBeLessThan(0);
    expect(scrollStep(790, view)).toBeGreaterThan(0);
  });

  it("scrolls faster the nearer the edge", () => {
    expect(Math.abs(scrollStep(2, view))).toBeGreaterThan(Math.abs(scrollStep(40, view)));
    expect(scrollStep(798, view)).toBeGreaterThan(scrollStep(760, view));
  });

  it("doesn't scroll away from the edges", () => {
    expect(scrollStep(400, view)).toBe(0);
    expect(scrollStep(48, view)).toBe(0);
    expect(scrollStep(752, view)).toBe(0);
  });

  it("measures from the scroller's own edges", () => {
    expect(scrollStep(110, { top: 100, bottom: 500 })).toBeLessThan(0);
    expect(scrollStep(300, { top: 100, bottom: 500 })).toBe(0);
  });
});
