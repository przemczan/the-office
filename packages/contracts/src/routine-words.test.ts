import { expect, it } from "vitest";
import { routineScheduleWords, type WordedSchedule } from "./routine-words.js";

const time = "06:00";
const cases: readonly (readonly [WordedSchedule, string])[] = [
  [{ kind: "days-of-the-week", weekdays: [1], everyWeeks: 1, time }, "Every Monday, 06:00"],
  [
    { kind: "days-of-the-week", weekdays: [1, 2, 3, 4, 5, 6, 7], everyWeeks: 1, time },
    "Every day, 06:00",
  ],
  [
    { kind: "days-of-the-week", weekdays: [1, 2, 3, 4, 5], everyWeeks: 1, time },
    "Every weekday, 06:00",
  ],
  [
    { kind: "days-of-the-week", weekdays: [1, 4, 5], everyWeeks: 2, time },
    "Every 2 weeks on Monday, Thursday and Friday, 06:00",
  ],
  [{ kind: "day-of-the-month", day: 31, everyMonths: 1, time }, "Day 31 of every month, 06:00"],
  [
    { kind: "day-of-the-month", day: "last", everyMonths: 3, time },
    "Last day of every 3 months, 06:00",
  ],
];

it.each(cases)("words %j", (schedule, words) => {
  expect(routineScheduleWords(schedule)).toBe(words);
});
