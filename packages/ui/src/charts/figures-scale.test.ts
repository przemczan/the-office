import { describe, expect, it } from "vitest";
import { placeLabels } from "./figures-layout.ts";
import { drawable, figuresScale, stackOf } from "./figures-scale.ts";
import { figureWords, percentWords, shortFigureWords, tickWords } from "./figures-words.ts";
import { lookOfSlice, placeNumbers, slicesOf } from "./shares-layout.ts";

describe("figuresScale", () => {
  it("fits small decimals, with ticks free of a decimal's tail", () => {
    expect(figuresScale([0.02, 0.08]).ticks).toEqual([0, 0.02, 0.04, 0.06, 0.08]);
    expect(figuresScale([0.3]).ticks).toEqual([0, 0.1, 0.2, 0.3]);
  });

  it("steps by whole numbers over whole values", () => {
    expect(figuresScale([12]).ticks).toEqual([0, 5, 10, 15]);
    expect(figuresScale([1]).ticks).toEqual([0, 1]);
  });

  it("holds zero between values on both sides of it", () => {
    expect(figuresScale([-30, 50]).ticks).toEqual([-40, -20, 0, 20, 40, 60]);
    expect(figuresScale([-5, -1])).toMatchObject({ from: -5, to: 0 });
  });

  it("has an axis where every value is zero", () => {
    expect(figuresScale([0, 0])).toEqual({ from: 0, to: 1, ticks: [0, 1] });
  });

  it("leaves zero out only when asked and only for values close together far from it", () => {
    const { from, to } = figuresScale([1000, 1010], { mayLeaveZeroOut: true });
    expect([from, to]).toEqual([1000, 1010]);
    expect(figuresScale([1000, 1010]).from).toBe(0);
    expect(figuresScale([5, 50], { mayLeaveZeroOut: true }).from).toBe(0);
    expect(figuresScale([7, 7], { mayLeaveZeroOut: true }).from).toBe(0);
  });

  it.each([
    [1.7e308, -1.7e308],
    [5e-324, 0],
    [1e16, 1e16 + 2],
  ])("keeps every tick a number of its own for %d and %d", (...values) => {
    const { ticks } = figuresScale(values.map(drawable), { mayLeaveZeroOut: true });
    expect(ticks.every(Number.isFinite)).toBe(true);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(ticks.length).toBeLessThan(9);
  });
});

it("stacks values over zero up and values under it down", () => {
  expect(stackOf([3, -2, 4, -1])).toEqual([
    { from: 0, to: 3 },
    { from: 0, to: -2 },
    { from: 3, to: 7 },
    { from: -2, to: -3 },
  ]);
});

describe("the words of figures", () => {
  it("write a value without a decimal's tail or a row of zeros", () => {
    expect(figureWords(0.1 + 0.2)).toBe("0.3");
    expect(figureWords(-1234567.5)).toBe("-1,234,567.5");
    expect(figureWords(2e21)).toBe("2E21");
    expect(figureWords(-0)).toBe("0");
    expect(shortFigureWords(1234567)).toBe("1.235M");
  });

  it("tell an axis's ticks apart", () => {
    expect(tickWords([0, 250_000, 500_000, 750_000, 1_000_000])).toEqual([
      "0",
      "250K",
      "500K",
      "750K",
      "1M",
    ]);
    expect(tickWords([1_000_000, 1_000_002, 1_000_004])).toEqual(["1M", "1.000002M", "1.000004M"]);
  });

  it("give a share of nothing and one next to nothing", () => {
    expect(percentWords(0, 0)).toBe("0%");
    expect(percentWords(1, 1_000_000)).toBe("<0.1%");
    expect(percentWords(1, 3)).toBe("33.3%");
  });
});

it.each([
  [31, 7],
  [31, 20],
  [12, 25],
  [6, 45],
  [3, 200],
])("places %d labels in slots of %d px, none over another or past the axis", (count, slot) => {
  const { labels } = placeLabels(Array<string>(count).fill("a label of some length"), slot);
  expect(labels.length).toBeGreaterThan(0);
  labels.forEach(({ left, width }, index) => {
    expect(width).toBeGreaterThan(0);
    const next = labels[index + 1]?.left ?? count * slot + 0.01;
    expect(left + width).toBeLessThanOrEqual(next);
  });
});

describe("the ring of shares", () => {
  it("has no slice for a share of nothing", () => {
    expect(slicesOf([1, 0, 3])).toEqual([
      { index: 0, from: 0, to: 0.25 },
      { index: 2, from: 0.25, to: 1 },
    ]);
    expect(slicesOf([0, 0])).toEqual([]);
  });

  it("puts no look beside itself, round the top too", () => {
    for (let count = 2; count <= 31; count += 1) {
      const looks = Array.from({ length: count }, (_, place) => lookOfSlice(place, count, 6));
      looks.forEach((look, place) => expect(look).not.toBe(looks[(place + 1) % count]));
    }
  });

  it("numbers slices inside, then outside, then not at all where numbers would collide", () => {
    const slices = slicesOf([90, 3, 1, 1, 5]);
    expect(placeNumbers(slices, { insideNeeds: 0.05, outsideNeeds: 0.025 })).toEqual([
      "inside",
      "outside",
      "none",
      "outside",
      "inside",
    ]);
  });
});
