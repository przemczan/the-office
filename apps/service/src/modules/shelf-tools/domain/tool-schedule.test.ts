import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  chosenSchedule,
  isSameSchedule,
  inOrder,
  dueSince,
  EVERY_DAY,
  nextDueAfter,
  scheduleProblems,
  type TimesOfDay,
  type ToolSchedule,
} from "./tool-schedule.js";

const ownTimeZone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = "Europe/Warsaw";
});

afterAll(() => {
  if (ownTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = ownTimeZone;
});

function at(times: string[], weekdays: TimesOfDay["weekdays"] = EVERY_DAY): TimesOfDay {
  return { kind: "times-of-day", times, weekdays };
}

function every(minutes: number): ToolSchedule {
  return { kind: "every", minutes };
}

function next(schedule: ToolSchedule, after: string): string {
  return nextDueAfter(schedule, new Date(after)).toISOString();
}

describe("a tool's schedule", () => {
  it("is due at each of its times, on its weekdays alone", () => {
    // 2026-12-25 is a Friday; Warsaw is an hour ahead of UTC.
    expect(next(at(["18:00", "06:00"]), "2026-12-25T00:00:00Z")).toBe("2026-12-25T05:00:00.000Z");
    expect(next(at(["18:00", "06:00"]), "2026-12-25T05:00:00Z")).toBe("2026-12-25T17:00:00.000Z");
    expect(next(at(["06:00"], [1]), "2026-12-25T00:00:00Z")).toBe("2026-12-28T05:00:00.000Z");
  });

  it("is due every so often, counted from midnight", () => {
    expect(next(every(15), "2026-12-25T09:07:00Z")).toBe("2026-12-25T09:15:00.000Z");
    expect(next(every(480), "2026-12-25T09:07:00Z")).toBe("2026-12-25T15:00:00.000Z");
    expect(next(every(720), "2026-12-25T12:00:00Z")).toBe("2026-12-25T23:00:00.000Z");
  });

  it("counts the due times missed, and gives the last of them and the next", () => {
    const missed = dueSince(
      every(60),
      new Date("2026-12-25T09:00:00Z"),
      new Date("2026-12-25T11:20:00Z"),
    );
    expect(missed).toEqual({
      count: 3,
      last: new Date("2026-12-25T11:00:00Z"),
      next: new Date("2026-12-25T12:00:00Z"),
    });
  });

  it("is due once at the change for the times the clocks skip, and once for those they repeat", () => {
    // On 2027-03-28 Warsaw's clocks go from 02:00 to 03:00, at 01:00 UTC.
    const spring = dueSince(
      every(15),
      new Date("2027-03-28T00:45:00Z"),
      new Date("2027-03-28T01:20:00Z"),
    );
    expect(spring).toMatchObject({ count: 3, last: new Date("2027-03-28T01:15:00Z") });
    // On 2026-10-25 they go from 03:00 back to 02:00, at 01:00 UTC.
    expect(next(at(["02:30"]), "2026-10-25T00:00:00Z")).toBe("2026-10-25T00:30:00.000Z");
    expect(next(at(["02:30"]), "2026-10-25T00:30:00Z")).toBe("2026-10-26T01:30:00.000Z");
  });

  it("leaves out a time too close after those the clocks skip", () => {
    // 02:50 is due at the change, 03:00, so 03:05 isn't and 03:20 is.
    const times = at(["02:50", "03:05", "03:20"]);
    const atTheChange = new Date("2027-03-28T01:00:00Z");
    expect(next(times, "2027-03-28T00:00:00Z")).toBe(atTheChange.toISOString());
    expect(dueSince(times, atTheChange, new Date("2027-03-28T01:06:00Z"))).toEqual({
      count: 1,
      last: atTheChange,
      next: new Date("2027-03-28T01:20:00Z"),
    });
  });

  it("keeps its times 15 minutes apart, across midnight too", () => {
    const tooClose = ["At least 15 minutes apart."];
    expect(scheduleProblems(at(["06:00", "06:15"]))).toEqual([]);
    expect(scheduleProblems(at(["06:14", "06:00"]))).toEqual(tooClose);
    expect(scheduleProblems(at(["06:00", "06:00"]))).toEqual(tooClose);
    expect(scheduleProblems(at(["23:55", "00:05"]))).toEqual(tooClose);
    expect(scheduleProblems(at(["23:55", "00:05"], [7, 1]))).toEqual(tooClose);
    expect(scheduleProblems(at(["23:55", "00:05"], [1, 3]))).toEqual([]);
  });

  it("compares a suggestion that names a day twice as the times a user keeps from it", () => {
    const suggested = inOrder(at(["18:00", "06:00"], [5, 1, 5]));
    expect(suggested).toEqual(at(["06:00", "18:00"], [1, 5]));
    expect(isSameSchedule(suggested, chosenSchedule(suggested))).toBe(true);
  });

  it("names what is missing or unknown", () => {
    expect(scheduleProblems(at([], []))).toEqual([
      "Choose at least one day of the week.",
      "Add at least one time.",
    ]);
    expect(scheduleProblems(at(["6:00"]))).toEqual(["A time is an hour and minutes, as 06:00."]);
    expect(scheduleProblems(every(20))).toHaveLength(1);
    expect(scheduleProblems(every(720))).toEqual([]);
  });
});
