import {
  timeMark as contractsTimeMark,
  withTimeMarksWorded as contractsWithTimeMarksWorded,
} from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { timeMark, utcWords, withTimeMarksWorded, withTimeMarksWordedInUtc } from "./time-marks.js";

const RESET = new Date("2026-11-13T14:00:00.000Z");

const word = (instant: string, form: string): string => `<${form} ${instant}>`;

describe("time marks", () => {
  it("are written as the contracts' are, and read by the contracts' pattern", () => {
    for (const form of ["short", "sentence"] as const) {
      expect(timeMark(RESET, form)).toBe(contractsTimeMark(RESET, form));
      const text = `It resets ${timeMark(RESET, form)}.`;
      expect(withTimeMarksWorded(text, word)).toBe(contractsWithTimeMarksWorded(text, word));
    }
  });

  it("are worded in UTC for what Agents read, leaving a text with none as it is", () => {
    expect(
      withTimeMarksWordedInUtc(`until ${timeMark(RESET, "short")}; ${timeMark(RESET, "sentence")}`),
    ).toBe("until 2026-11-13 14:00 UTC; at 2026-11-13 14:00 UTC");
    expect(withTimeMarksWordedInUtc("No time here.")).toBe("No time here.");
    expect(utcWords("2026-11-13T14:00:00.000Z")).toBe("2026-11-13 14:00 UTC");
  });
});
