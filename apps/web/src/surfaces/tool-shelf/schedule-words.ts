import {
  SHELF_TOOL_SCHEDULE_MINUTES_APART,
  WEEKDAY_NAMES,
  type ShelfToolSchedule,
} from "@the-office/contracts";
import { clockOf, dayOf, sameDay } from "../../shell/time.ts";

export type TimesOfDay = Extract<ShelfToolSchedule, { kind: "times-of-day" }>;
export type Weekday = TimesOfDay["weekdays"][number];

export const EVERY_DAY: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];
const WORKING_WEEK = "1,2,3,4,5";
const MINUTES_A_DAY = 24 * 60;

export const TOO_CLOSE = `At least ${SHELF_TOOL_SCHEDULE_MINUTES_APART} minutes apart.`;

/** Why nothing is saved while a time stands in its field: it would be left out unseen. */
export const TIME_NOT_ADDED = "Add the time you typed, or clear it.";

/** Why the schedule can't be kept, as the service judges it (`tool-schedule.ts`); nothing for a good one. */
export function scheduleProblem(schedule: ShelfToolSchedule): string | undefined {
  if (schedule.kind === "every") return undefined;
  if (schedule.times.length === 0) return "Add at least one time.";
  if (schedule.weekdays.length === 0) return "Choose at least one day of the week.";
  return hasTimesTooClose(schedule) ? TOO_CLOSE : undefined;
}

/** Whether two times are too close, across midnight too where a day follows another. */
export function hasTimesTooClose({ times, weekdays }: TimesOfDay): boolean {
  const minutes = times.map(minutesIntoDay).toSorted((one, other) => one - other);
  const [first, last] = [minutes[0], minutes.at(-1)];
  if (first === undefined || last === undefined) return false;
  if (minutes.some((at, index) => index > 0 && areClose(minutes[index - 1] ?? 0, at))) return true;
  const hasDaysInARow = weekdays.some((day) => weekdays.some((next) => next === (day % 7) + 1));
  return hasDaysInARow && areClose(last, first + MINUTES_A_DAY);
}

function areClose(earlier: number, later: number): boolean {
  return later - earlier < SHELF_TOOL_SCHEDULE_MINUTES_APART;
}

function minutesIntoDay(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function isSameSchedule(one: ShelfToolSchedule, other: ShelfToolSchedule): boolean {
  if (one.kind === "every") return other.kind === "every" && one.minutes === other.minutes;
  return (
    other.kind === "times-of-day" &&
    one.times.toSorted().join() === other.times.toSorted().join() &&
    one.weekdays.toSorted().join() === other.weekdays.toSorted().join()
  );
}

const BOTH = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** "every 15 minutes", "every hour", "every 2 hours". */
export function everyWords(minutes: number): string {
  if (minutes < 60) return `every ${minutes} minutes`;
  return minutes === 60 ? "every hour" : `every ${minutes / 60} hours`;
}

/** "every day at 06:00", "every Monday and Friday at 06:00 and 18:00", "every 2 hours". */
export function scheduleWords(schedule: ShelfToolSchedule): string {
  if (schedule.kind === "every") return everyWords(schedule.minutes);
  const weekdays = schedule.weekdays.toSorted();
  const days =
    weekdays.length === EVERY_DAY.length
      ? "day"
      : weekdays.join() === WORKING_WEEK
        ? "weekday"
        : BOTH.format(weekdays.map((day) => WEEKDAY_NAMES[day]));
  return `every ${days} at ${BOTH.format(schedule.times.toSorted())}`;
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" });

/** "today at 16:00", "tomorrow at 03:00", and "Mon 14 Dec at 06:00" after, in the reader's zone. */
export function dueWords(isoTime: string, now: Date = new Date()): string {
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day = sameDay(isoTime, now)
    ? "today"
    : sameDay(isoTime, tomorrow)
      ? "tomorrow"
      : `${WEEKDAY.format(new Date(isoTime))} ${dayOf(isoTime, now)}`;
  return `${day} at ${clockOf(isoTime)}`;
}
