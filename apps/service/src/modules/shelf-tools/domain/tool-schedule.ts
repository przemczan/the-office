import {
  atTimeOfDay,
  isTimeOfDay,
  weekdayOf,
  type TimeOfDay,
  type Weekday,
} from "../../routines/index.domain.js";
import { ShelfToolRefused } from "./shelf-tool-refused.js";

/** Due at each of `times` on each of `weekdays`. */
export interface TimesOfDay {
  readonly kind: "times-of-day";
  readonly times: readonly TimeOfDay[];
  readonly weekdays: readonly Weekday[];
}

/** Due every `minutes`, counted from midnight each day. */
export interface EverySoOften {
  readonly kind: "every";
  readonly minutes: number;
}

/** When a tool's background part is started by the clock (spec §2.19.1, "Schedule"). */
export type ToolSchedule = TimesOfDay | EverySoOften;

export const EVERY_DAY: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];
/** The least time between two due times, which keeps a tool to one scheduled run in it. */
export const MINUTES_APART = 15;
export const EVERY_MINUTES: readonly number[] = [15, 30, 60, 120, 180, 240, 360, 480, 720];

const MINUTES_A_DAY = 24 * 60;

/** Every reason the schedule can't be kept, in the UI's words; none for a good one. */
export function scheduleProblems(schedule: ToolSchedule): string[] {
  if (schedule.kind === "every") {
    return EVERY_MINUTES.includes(schedule.minutes)
      ? []
      : ["A tool runs every 15 or 30 minutes, or every 1, 2, 3, 4, 6, 8 or 12 hours."];
  }
  const { times, weekdays } = schedule;
  const problems: string[] = [];
  if (weekdays.length === 0) problems.push("Choose at least one day of the week.");
  if (weekdays.some((day) => !EVERY_DAY.includes(day))) {
    problems.push("A day of the week is from 1 for Monday to 7 for Sunday.");
  }
  if (times.length === 0) problems.push("Add at least one time.");
  if (!times.every(isTimeOfDay)) problems.push("A time is an hour and minutes, as 06:00.");
  else if (hasTimesTooClose(times, weekdays)) {
    problems.push(`At least ${MINUTES_APART} minutes apart.`);
  }
  return problems;
}

/** The schedule a user set, `inOrder`; refused with every problem. */
export function chosenSchedule(given: ToolSchedule): ToolSchedule {
  const problems = scheduleProblems(given);
  if (problems.length > 0) throw new ShelfToolRefused(problems);
  return given.kind === "every" ? { kind: given.kind, minutes: given.minutes } : inOrder(given);
}

/** The same times and days, earliest first, a day named twice once, so two alike compare as one. */
export function inOrder({ kind, times, weekdays }: TimesOfDay): TimesOfDay {
  return {
    kind,
    times: times.toSorted(),
    weekdays: [...new Set(weekdays)].toSorted((one, other) => one - other),
  };
}

export function isSameSchedule(one: ToolSchedule, other: ToolSchedule): boolean {
  if (one.kind === "every") return other.kind === "every" && one.minutes === other.minutes;
  return (
    other.kind === "times-of-day" &&
    one.times.join() === other.times.join() &&
    one.weekdays.join() === other.weekdays.join()
  );
}

/** The first time after `after` that the schedule, which has no `scheduleProblems`, is due. */
export function nextDueAfter(schedule: ToolSchedule, after: Date): Date {
  for (const due of dueTimes(schedule, new Date(after.getTime() + 1))) return due;
  throw new Error("A schedule without problems is always due again.");
}

/** The due times that came by `now`, of which `firstDue` is the first, and the one after them. */
export interface DueTimes {
  readonly count: number;
  readonly last: Date;
  readonly next: Date;
}

/** What came due from `firstDue` to `now`, which is no earlier: the times missed are among them. */
export function dueSince(schedule: ToolSchedule, firstDue: Date, now: Date): DueTimes {
  let count = 1;
  let last = firstDue;
  for (const due of dueTimes(schedule, soonestAfter(firstDue))) {
    if (due > now) return { count, last, next: due };
    count += 1;
    last = due;
  }
  throw new Error("A schedule without problems is always due again.");
}

/** Every due time from `from` on, soonest first, without end; one the clocks repeat comes once. */
function* dueTimes(schedule: ToolSchedule, from: Date): Generator<Date> {
  const { times, weekdays } = asTimesOfDay(schedule);
  let soonest = from;
  for (let ahead = 0; ; ahead += 1) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ahead);
    if (!weekdays.includes(weekdayOf(day))) continue;
    for (const time of times) {
      const due = atTimeOfDay(day, time);
      // Times the clocks skip all fall on the moment of the change, close to those just after it.
      if (due < soonest) continue;
      soonest = soonestAfter(due);
      yield due;
    }
  }
}

function soonestAfter(due: Date): Date {
  return new Date(due.getTime() + MINUTES_APART * 60_000);
}

/** The schedule by its times, earliest first. */
function asTimesOfDay(schedule: ToolSchedule): Omit<TimesOfDay, "kind"> {
  if (schedule.kind === "times-of-day") {
    return { times: schedule.times.toSorted(), weekdays: schedule.weekdays };
  }
  const { minutes } = schedule;
  return {
    times: Array.from({ length: MINUTES_A_DAY / minutes }, (_, index) =>
      timeOfDayAt(index * minutes),
    ),
    weekdays: EVERY_DAY,
  };
}

function timeOfDayAt(minutes: number): TimeOfDay {
  const [hour, minute] = [Math.floor(minutes / 60), minutes % 60];
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Whether two times are too close, across midnight too where a day follows another. */
function hasTimesTooClose(times: readonly TimeOfDay[], weekdays: readonly Weekday[]): boolean {
  const minutes = times.map(minutesIntoDay).toSorted((one, other) => one - other);
  const [first, last] = [minutes[0], minutes.at(-1)];
  if (first === undefined || last === undefined) return false;
  if (minutes.some((at, index) => index > 0 && at - (minutes[index - 1] ?? 0) < MINUTES_APART)) {
    return true;
  }
  const hasDaysInARow = weekdays.some((day) => weekdays.some((next) => next === (day % 7) + 1));
  return hasDaysInARow && first + MINUTES_A_DAY - last < MINUTES_APART;
}

function minutesIntoDay(time: TimeOfDay): number {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  return hours * 60 + minutes;
}
