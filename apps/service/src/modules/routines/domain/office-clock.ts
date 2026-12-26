// The office's clock, the service's own time zone, as every schedule of The Office reads it (spec
// 2.20, "Schedule"): the clock changes are dealt with here alone.

/** A day of the week, from 1 for Monday to 7 for Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** A time of day on the office's clock, as `HH:MM`. */
export type TimeOfDay = string;

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isTimeOfDay(time: string): boolean {
  return TIME_OF_DAY.test(time);
}

export function weekdayOf(day: Date): Weekday {
  return (day.getDay() || 7) as Weekday;
}

/**
 * The instant the day reaches `time`: the first one where the clocks repeat it, and the moment of
 * the change where they skip it, which `Date` alone would put as long after the change as `time`
 * is into the gap.
 */
export function atTimeOfDay(day: Date, time: TimeOfDay): Date {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  const due = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
  const pastTheChange = minutesIntoDay(due) - (hours * 60 + minutes);
  if (pastTheChange === 0) return due;
  const beforeTheChange = new Date(due.getTime() - pastTheChange * 60_000);
  return changeBetween(beforeTheChange, due);
}

function minutesIntoDay(at: Date): number {
  return at.getHours() * 60 + at.getMinutes();
}

/** The first minute after `before` with `after`'s offset from UTC. */
function changeBetween(before: Date, after: Date): Date {
  let at = new Date(before);
  while (at < after && at.getTimezoneOffset() !== after.getTimezoneOffset()) {
    at = new Date(at.getTime() + 60_000);
  }
  return at;
}
