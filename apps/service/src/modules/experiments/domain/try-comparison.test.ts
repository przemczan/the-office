import { describe, expect, it } from "vitest";
import { gotWorse, improvementNeeded, isImproved, standingScore } from "./try-comparison.js";

const STEADY = { varying: false, spread: 0 };

describe("Comparing a try (spec 2.21)", () => {
  it("needs the smallest improvement, or the spread while the score varies more than that", () => {
    expect(improvementNeeded(1, STEADY)).toBe(1);
    expect(improvementNeeded(1, { varying: true, spread: 4.1 })).toBe(4.1);
    expect(improvementNeeded(5, { varying: true, spread: 4.1 })).toBe(5);
    expect(improvementNeeded(1, { varying: true, spread: null })).toBe(1);
  });

  it.each([
    ["lower", 98, 100, 1, true],
    ["lower", 99, 100, 1, true],
    ["lower", 99.5, 100, 1, false],
    ["lower", 101, 100, 1, false],
    ["higher", 102, 100, 1, true],
    ["higher", 98, 100, 1, false],
    ["higher", -90, -100, 1, true],
    ["lower", 100, 100, 0, false],
    ["higher", 0.001, 0, 50, true],
  ] as const)("%s is better: %d against %d, needing %d%%, is improved: %s", (...given) => {
    const [better, score, best, needed, improved] = given;
    expect(isImproved(better, score, best, needed)).toBe(improved);
  });

  it("shows a score as it would stand beside the start", () => {
    expect(standingScore(39.8, { standing: 40, beside: 44 })).toBeCloseTo(36.2, 1);
    expect(standingScore(-3, { standing: 10, beside: 12 })).toBe(-5);
    expect(standingScore(39.8, { standing: 44, beside: 44 })).toBe(39.8);
  });

  it("lets a check's number get worse by its limit, or by its spread at the start", () => {
    const check = {
      kind: "must-not-get-worse",
      command: null,
      label: "coverage",
      better: "higher",
      mayGetWorseBy: 2,
    } as const;
    const steady = { value: 100, unit: "%", ...STEADY };
    expect(gotWorse(check, 98, steady)).toBe(false);
    expect(gotWorse(check, 97, steady)).toBe(true);
    expect(gotWorse(check, 120, steady)).toBe(false);
    expect(gotWorse(check, 97, { ...steady, varying: true, spread: 5 })).toBe(false);
  });
});
