import type { RoutineSchedule } from "./routines.js";

/** A schedule as the words need it, so a record that keeps its days read-only words it too. */
export type WordedSchedule =
  | {
      readonly kind: "days-of-the-week";
      readonly weekdays: readonly Weekday[];
      readonly everyWeeks: number;
      readonly time: string;
    }
  | {
      readonly kind: "day-of-the-month";
      readonly day: number | "last";
      readonly everyMonths: number;
      readonly time: string;
    };

type Weekday = Extract<RoutineSchedule, { kind: "days-of-the-week" }>["weekdays"][number];

export const WEEKDAY_NAMES: Readonly<Record<Weekday, string>> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

const DAYS_IN_A_WEEK = 7;
const WORKING_WEEK = "1,2,3,4,5";

/** A Routine's schedule as its page, a card and an Agent read it: "Every Monday, 06:00". */
export function routineScheduleWords(schedule: WordedSchedule): string {
  return `${daysWords(schedule)}, ${schedule.time}`;
}

function daysWords(schedule: WordedSchedule): string {
  if (schedule.kind === "day-of-the-month") {
    const day = schedule.day === "last" ? "Last day" : `Day ${schedule.day}`;
    return schedule.everyMonths === 1
      ? `${day} of every month`
      : `${day} of every ${schedule.everyMonths} months`;
  }
  const { everyWeeks } = schedule;
  const weekdays = schedule.weekdays.toSorted((first, second) => first - second);
  const everyDay = weekdays.length === DAYS_IN_A_WEEK;
  const names = weekdays.map((weekday) => WEEKDAY_NAMES[weekday]);
  const days =
    names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  if (everyWeeks > 1) {
    return everyDay
      ? `Every day of every ${everyWeeks} weeks`
      : `Every ${everyWeeks} weeks on ${days}`;
  }
  if (everyDay) return "Every day";
  return weekdays.join(",") === WORKING_WEEK ? "Every weekday" : `Every ${days}`;
}
