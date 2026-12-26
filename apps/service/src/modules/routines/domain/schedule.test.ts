import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  nextDueTimes,
  scheduleProblems,
  type DayOfTheMonth,
  type DaysOfTheWeek,
  type Schedule,
} from "./schedule.js";

const ownTimeZone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = "Europe/Warsaw";
});

afterAll(() => {
  if (ownTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = ownTimeZone;
});

function weekly(changes: Partial<DaysOfTheWeek> = {}): DaysOfTheWeek {
  return { kind: "days-of-the-week", weekdays: [1], everyWeeks: 1, time: "06:00", ...changes };
}

function monthly(changes: Partial<DayOfTheMonth> = {}): DayOfTheMonth {
  return { kind: "day-of-the-month", day: 1, everyMonths: 1, time: "06:00", ...changes };
}

/** The next three due times as instants, for a schedule saved at `savedAt`. */
function next(schedule: Schedule, savedAt: string, after = savedAt): string[] {
  return nextDueTimes(schedule, new Date(savedAt), new Date(after), 3).map((due) =>
    due.toISOString(),
  );
}

describe("A schedule on days of the week", () => {
  it("is due on each named day, at its time on the office's clock", () => {
    // Saved on a Wednesday.
    expect(next(weekly({ weekdays: [1, 5] }), "2026-12-09T12:00:00Z")).toEqual([
      "2026-12-11T05:00:00.000Z",
      "2026-12-14T05:00:00.000Z",
      "2026-12-18T05:00:00.000Z",
    ]);
  });

  it("is due later the same day, but not at the very time it is asked from", () => {
    expect(next(weekly(), "2026-12-14T04:59:00Z")[0]).toBe("2026-12-14T05:00:00.000Z");
    expect(next(weekly(), "2026-12-14T05:00:00Z")[0]).toBe("2026-12-21T05:00:00.000Z");
  });

  it("counts every few weeks from the first due time after it was saved", () => {
    const everyTwoWeeks = weekly({ weekdays: [1, 5], everyWeeks: 2 });
    const fromTheFirstFriday = [
      "2026-12-11T05:00:00.000Z",
      "2026-12-21T05:00:00.000Z",
      "2026-12-25T05:00:00.000Z",
    ];
    expect(next(everyTwoWeeks, "2026-12-09T12:00:00Z")).toEqual(fromTheFirstFriday);
    expect(next(everyTwoWeeks, "2026-12-09T12:00:00Z", "2026-12-12T00:00:00Z").slice(0, 2)).toEqual(
      fromTheFirstFriday.slice(1),
    );
  });
});

describe("A schedule on a day of the month", () => {
  it("is due on a shorter month's last day", () => {
    expect(next(monthly({ day: 31 }), "2027-01-15T12:00:00Z")).toEqual([
      "2027-01-31T05:00:00.000Z",
      "2027-02-28T05:00:00.000Z",
      "2027-03-31T04:00:00.000Z",
    ]);
  });

  it("counts every few months from the first due time after it was saved", () => {
    expect(next(monthly({ day: "last", everyMonths: 3 }), "2026-12-31T12:00:00Z")).toEqual([
      "2027-01-31T05:00:00.000Z",
      "2027-04-30T04:00:00.000Z",
      "2027-07-31T04:00:00.000Z",
    ]);
  });
});

describe("A change of the clocks", () => {
  const nightly = weekly({ weekdays: [1, 2, 3, 4, 5, 6, 7], time: "02:30" });

  it("makes a skipped time due as the clocks change", () => {
    // On 28 March 2027 the clocks go from 02:00 to 03:00, at 01:00 UTC.
    expect(next(nightly, "2027-03-27T12:00:00Z").slice(0, 2)).toEqual([
      "2027-03-28T01:00:00.000Z",
      "2027-03-29T00:30:00.000Z",
    ]);
  });

  it("makes a repeated time due once, the first time", () => {
    // On 25 October 2026 the clocks go from 03:00 back to 02:00, at 01:00 UTC.
    expect(next(nightly, "2026-10-24T12:00:00Z").slice(0, 2)).toEqual([
      "2026-10-25T00:30:00.000Z",
      "2026-10-26T01:30:00.000Z",
    ]);
  });
});

describe("scheduleProblems", () => {
  it("finds none in a good schedule", () => {
    expect(scheduleProblems(weekly())).toEqual([]);
    expect(scheduleProblems(monthly({ day: "last", everyMonths: 12 }))).toEqual([]);
  });

  it("names everything wrong at once", () => {
    expect(scheduleProblems(weekly({ weekdays: [], everyWeeks: 5, time: "24:00" }))).toHaveLength(
      3,
    );
    expect(scheduleProblems(monthly({ day: 32, everyMonths: 4 }))).toHaveLength(2);
  });
});
