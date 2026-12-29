import { describe, expect, it } from "vitest";
import { layLogAxis, logTicks } from "./log-axis.ts";

const USUAL = { from: 50_000, to: 5_000_000 };

describe("layLogAxis", () => {
  it("keeps its usual ends while the values are within them", () => {
    const axis = layLogAxis([60_000, 4_000_000], USUAL);

    expect([axis.from, axis.to]).toEqual([50_000, 5_000_000]);
    expect(axis.placeOf(50_000)).toBe(0);
    expect(axis.placeOf(500_000)).toBeCloseTo(0.5);
    expect(axis.placeOf(5_000_000)).toBeCloseTo(1);
  });

  it("goes on to the next round value past a smaller or a larger one", () => {
    const axis = layLogAxis([3_000, 12_000_000], USUAL);

    expect([axis.from, axis.to]).toEqual([2_000, 20_000_000]);
  });

  it("stands 0 at its start, which 0 doesn't move", () => {
    const axis = layLogAxis([0, 100_000], USUAL);

    expect(axis.from).toBe(50_000);
    expect(axis.placeOf(0)).toBe(0);
  });

  it("sets a value and its double equally far apart everywhere", () => {
    const axis = layLogAxis([], USUAL);

    expect(axis.placeOf(200_000) - axis.placeOf(100_000)).toBeCloseTo(axis.spanOf(2));
    expect(axis.placeOf(4_000_000) - axis.placeOf(2_000_000)).toBeCloseTo(axis.spanOf(2));
  });
});

describe("logTicks", () => {
  it("gives the round values, and every other one where there is less room", () => {
    const axis = layLogAxis([], USUAL);

    expect(logTicks(axis, 12)).toEqual([
      50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000,
    ]);
    expect(logTicks(axis, 5)).toEqual([50_000, 200_000, 1_000_000, 5_000_000]);
  });
});
