import { describe, expect, it } from "vitest";
import { medianOf, readScore } from "./score.js";

describe("reading a score", () => {
  it.each([
    ["score: 12.5", "score", 12.5, ""],
    ["score=3", "score", 3, ""],
    ["Duration  45.32s", "Duration", 45.32, "s"],
    ["SCORE : -1.5e-3", "score", -0.0015, ""],
    ["coverage 81.2%", "coverage", 81.2, "%"],
    ["The score is out.\nscore: 7.", "score", 7, ""],
    ["\u001b[32mscore\u001b[0m: \u001b[1m9\u001b[0m", "score", 9, ""],
    ["Time (ms): 950ms", "Time (ms)", 950, "ms"],
    ["score=12", "score=", 12, ""],
    ["Total: $12.5", "Total: $", 12.5, ""],
    ["Passed 3/5", "Passed", 3, ""],
    ["Time 12 340", "Time", 12, ""],
  ])("reads %j", (output, label, value, unit) => {
    expect(readScore(output, label)).toEqual({ value, unit });
  });

  it("takes the last line that has a score", () => {
    expect(readScore("score: 1\r\nscore: 2\nscore: none\ndone", "score")?.value).toBe(2);
  });

  it.each([
    "",
    "12.5",
    "score:",
    "score: fast",
    "highscore: 5",
    "score2: 5",
    "score: 1,234",
    "score: 1.2.3",
    "score: 1e999",
    "score: 1_000",
    "score: 1'234",
    "score: 1\u202f234",
    "score: 1:23",
    "score: 0m45.320s",
    "score: 1m 23s",
    "score: 1 min 2.5 s",
    "score: 950\nscore: 1,050",
  ])("finds no score in %j", (output) => {
    expect(readScore(output, "score")).toBeUndefined();
  });
});

describe("the median", () => {
  it("is the middle run, whatever their order", () => {
    expect(medianOf([9, 1, 5])).toBe(5);
    expect(medianOf([4])).toBe(4);
  });

  it("is the mean of the middle two of an even number", () => {
    expect(medianOf([10, 1, 4, 2])).toBe(3);
  });

  it("isn't there for no runs", () => {
    expect(() => medianOf([])).toThrow("no median");
  });
});
