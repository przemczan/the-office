import { describe, expect, it } from "vitest";
import { capReadingsOf } from "../../../shell/usage-cap/cap-readings.ts";
import { capStandingWords, dueWords, nextDueLine } from "./routine-words.ts";

const NOW = new Date(2026, 11, 9, 10, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();

describe("when a Routine is next due", () => {
  it("names today and tomorrow, and the day after that", () => {
    expect(dueWords(at(9, 13), NOW)).toBe("today, 13:00");
    expect(dueWords(at(10, 6), NOW)).toBe("tomorrow, 06:00");
    expect(dueWords(at(14, 6), NOW)).toBe("Mon 14 Dec, 06:00");
  });

  it("is Off with no due time", () => {
    expect(nextDueLine({ nextDue: [] }, NOW)).toBe("Off");
    expect(nextDueLine({ nextDue: [at(14, 6)] }, NOW)).toBe("Next Mon 14 Dec, 06:00");
  });
});

describe("a Routine's cap on each engine", () => {
  const CAP = { fiveHour: 50, sevenDay: 80, dailyCap: 40 };

  it("weighs both windows, or each Daily cap that is set", () => {
    const readings = capReadingsOf(
      [
        {
          engineId: "max",
          name: "Claude Max",
          measure: { kind: "usage-windows", fiveHour: 56, sevenDay: null },
        },
        {
          engineId: "api",
          name: "API",
          measure: { kind: "daily-cap", tokens: { cap: 200, used: 50 }, dollars: null },
        },
      ],
      CAP,
    );

    expect(readings).toEqual([
      { part: "fiveHour", label: "Claude Max · 5-hour window", used: 56, cap: 50 },
      { part: "sevenDay", label: "Claude Max · 7-day window", used: null, cap: 80 },
      { part: "dailyCap", label: "API · Daily cap on tokens", used: 25, cap: 40 },
    ]);
    expect(readings.map(capStandingWords)).toEqual([
      "Past the cap",
      "Not read yet",
      "Under the cap",
    ]);
  });
});
