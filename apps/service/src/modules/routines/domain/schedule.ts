import {
  atTimeOfDay,
  isTimeOfDay,
  weekdayOf,
  type TimeOfDay,
  type Weekday,
} from "./office-clock.js";

export type { TimeOfDay, Weekday };

/** Due on each of `weekdays`, every `everyWeeks` weeks. */
export interface DaysOfTheWeek {
  readonly kind: "days-of-the-week";
  readonly weekdays: readonly Weekday[];
  readonly everyWeeks: number;
  readonly time: TimeOfDay;
}

/** Due on `day`, every `everyMonths` months; a month without that day is due on its last. */
export interface DayOfTheMonth {
  readonly kind: "day-of-the-month";
  readonly day: number | "last";
  readonly everyMonths: number;
  readonly time: TimeOfDay;
}

/** When a Routine is due (spec 2.20, "Schedule"): once a day at most, on the office's clock. */
export type Schedule = DaysOfTheWeek | DayOfTheMonth;

export const EVERY_WEEKS: readonly number[] = [1, 2, 3, 4];
export const EVERY_MONTHS: readonly number[] = [1, 2, 3, 6, 12];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Every reason the schedule can't be saved, in the UI's words; none for a good one. */
export function scheduleProblems(schedule: Schedule): string[] {
  const problems: string[] = [];
  if (schedule.kind === "days-of-the-week") {
    if (schedule.weekdays.length === 0) problems.push("Choose at least one day of the week.");
    if (!EVERY_WEEKS.includes(schedule.everyWeeks)) {
      problems.push("A Routine is due every 1, 2, 3 or 4 weeks.");
    }
  } else {
    if (schedule.day !== "last" && !isDayOfAMonth(schedule.day)) {
      problems.push("The day of the month is from 1 to 31, or the last day.");
    }
    if (!EVERY_MONTHS.includes(schedule.everyMonths)) {
      problems.push("A Routine is due every 1, 2, 3, 6 or 12 months.");
    }
  }
  if (!isTimeOfDay(schedule.time)) problems.push("The time is an hour and minutes, as 06:00.");
  return problems;
}

/**
 * The next `count` times after `after` that a schedule saved at `savedAt` is due, soonest first.
 * Every few weeks or months counts from the first due time after it was saved. The schedule has no
 * `scheduleProblems`.
 */
export function nextDueTimes(
  schedule: Schedule,
  savedAt: Date,
  after: Date,
  count: number,
): readonly Date[] {
  const first = firstDueAfter(schedule, savedAt, () => true);
  const isInTurn = (day: Date): boolean => periodsBetween(schedule, first, day) === 0;
  const times: Date[] = [];
  let from = after < savedAt ? savedAt : after;
  while (times.length < count) {
    from = firstDueAfter(schedule, from, isInTurn);
    times.push(from);
  }
  return times;
}

/** The first time after `after` on a day the schedule names and `isInTurn` lets through. */
function firstDueAfter(schedule: Schedule, after: Date, isInTurn: (day: Date) => boolean): Date {
  for (let ahead = 0; ; ahead += 1) {
    const day = new Date(after.getFullYear(), after.getMonth(), after.getDate() + ahead);
    if (!namesDay(schedule, day) || !isInTurn(day)) continue;
    const due = atTimeOfDay(day, schedule.time);
    if (due > after) return due;
  }
}

function namesDay(schedule: Schedule, day: Date): boolean {
  if (schedule.kind === "days-of-the-week") return schedule.weekdays.includes(weekdayOf(day));
  const lastDay = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
  const dueDay = schedule.day === "last" ? lastDay : Math.min(schedule.day, lastDay);
  return day.getDate() === dueDay;
}

/** How far `day`'s week or month is into the schedule's turn that `first`'s began; 0 is due. */
function periodsBetween(schedule: Schedule, first: Date, day: Date): number {
  return schedule.kind === "days-of-the-week"
    ? (weekNumber(day) - weekNumber(first)) % schedule.everyWeeks
    : (monthNumber(day) - monthNumber(first)) % schedule.everyMonths;
}

/** Weeks counted from Monday, by the calendar day alone, so a clock change never shifts one. */
function weekNumber(day: Date): number {
  const calendarDay = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / DAY_MS;
  return (calendarDay - (weekdayOf(day) - 1)) / 7;
}

function monthNumber(day: Date): number {
  return day.getFullYear() * 12 + day.getMonth();
}

function isDayOfAMonth(day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}
