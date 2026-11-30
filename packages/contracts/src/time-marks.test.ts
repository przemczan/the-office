import { describe, expect, it } from "vitest";
import { timeMark, withTimeMarksWorded } from "./time-marks.js";

describe("time marks", () => {
  it("writes the instant in the short and the sentence form", () => {
    const at = new Date("2026-11-13T14:00:00.000Z");
    expect(timeMark(at, "short")).toBe("{time:2026-11-13T14:00:00.000Z}");
    expect(timeMark("2026-11-13T14:00:00.000Z", "sentence")).toBe("{at:2026-11-13T14:00:00.000Z}");
  });

  it("words every mark of a text with its form, leaving the rest as it is", () => {
    const text = `It resets ${timeMark("2026-11-13T14:00:00.000Z", "sentence")}; short ${timeMark("2026-11-14T09:30:00.000Z", "short")}. {time} stays.`;
    const worded = withTimeMarksWorded(text, (instant, form) => `<${form} ${instant}>`);
    expect(worded).toBe(
      "It resets <sentence 2026-11-13T14:00:00.000Z>; short <short 2026-11-14T09:30:00.000Z>. {time} stays.",
    );
  });

  it("leaves a text with no mark as it is", () => {
    expect(withTimeMarksWorded("No time here.", () => "x")).toBe("No time here.");
  });

  it("writes any instant as toISOString does, and reads no other braces as a mark", () => {
    expect(timeMark("2026-11-13T15:00:00+01:00", "short")).toBe("{time:2026-11-13T14:00:00.000Z}");
    const title = "Fix {at:noon} and {time:2026-11-13}";
    expect(withTimeMarksWorded(title, () => "x")).toBe(title);
  });
});
