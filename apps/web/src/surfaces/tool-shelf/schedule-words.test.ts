import type { ShelfToolSchedule } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  dueWords,
  EVERY_DAY,
  isSameSchedule,
  scheduleProblem,
  scheduleWords,
  type Weekday,
} from "./schedule-words.ts";

const at = (times: string[], weekdays: readonly Weekday[] = EVERY_DAY): ShelfToolSchedule => ({
  kind: "times-of-day",
  times,
  weekdays: [...weekdays],
});
const every = (minutes: number): ShelfToolSchedule => ({ kind: "every", minutes });

describe("a tool's schedule in words", () => {
  it("names its times and days, or how often", () => {
    expect(scheduleWords(at(["06:00"]))).toBe("every day at 06:00");
    expect(scheduleWords(at(["18:00", "06:00"], [1, 2, 3, 4, 5]))).toBe(
      "every weekday at 06:00 and 18:00",
    );
    expect(scheduleWords(at(["06:00"], [5, 1, 3]))).toBe(
      "every Monday, Wednesday and Friday at 06:00",
    );
    expect([15, 60, 120].map((minutes) => scheduleWords(every(minutes)))).toEqual([
      "every 15 minutes",
      "every hour",
      "every 2 hours",
    ]);
  });

  it("names the next due time by its day", () => {
    const now = new Date("2025-12-24T14:20:00");
    const due = (time: string) => dueWords(new Date(time).toISOString(), now);
    expect(due("2025-12-24T16:00:00")).toBe("today at 16:00");
    expect(due("2025-12-25T03:00:00")).toBe("tomorrow at 03:00");
    expect(due("2025-12-29T06:00:00")).toBe("Mon 29 Dec at 06:00");
  });
});

describe("a tool's schedule", () => {
  it("needs a time and a day, and its times 15 minutes apart, across midnight too", () => {
    const tooClose = "At least 15 minutes apart.";
    expect(scheduleProblem(at([]))).toBe("Add at least one time.");
    expect(scheduleProblem(at(["06:00"], []))).toBe("Choose at least one day of the week.");
    expect(scheduleProblem(at(["06:00", "06:14"]))).toBe(tooClose);
    expect(scheduleProblem(at(["06:00", "06:15"]))).toBeUndefined();
    expect(scheduleProblem(at(["00:05", "23:55"], [7, 1]))).toBe(tooClose);
    expect(scheduleProblem(at(["00:05", "23:55"], [1, 3]))).toBeUndefined();
    expect(scheduleProblem(every(15))).toBeUndefined();
  });

  it("is the same whatever the order of its times and days", () => {
    expect(isSameSchedule(at(["18:00", "06:00"], [5, 1]), at(["06:00", "18:00"], [1, 5]))).toBe(
      true,
    );
    expect(isSameSchedule(at(["06:00"]), every(60))).toBe(false);
  });
});
