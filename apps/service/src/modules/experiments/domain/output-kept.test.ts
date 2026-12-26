import { describe, expect, it } from "vitest";
import { isOutputRemoved } from "./output-kept.js";

const day = (n: number) => new Date(Date.UTC(2031, 0, n));

describe("How long an output is kept (spec 2.21)", () => {
  it("is 30 days after the Experiment ended", () => {
    expect(isOutputRemoved(day(2), day(1), day(32))).toBe(false);
    expect(isOutputRemoved(day(2), day(1), day(33))).toBe(true);
  });

  it("is 30 days after a final check run later than that", () => {
    expect(isOutputRemoved(day(2), day(40), day(41))).toBe(false);
    expect(isOutputRemoved(day(2), day(40), day(71))).toBe(true);
  });

  it("has no end while the Experiment goes on", () => {
    expect(isOutputRemoved(null, day(1), day(300))).toBe(false);
  });
});
