import { withTimeMarksWorded } from "@the-office/contracts";

// Times as details and logs show them (design-system/readme.md, Content fundamentals): absolute as
// "25 Oct", "25 Oct, 14:02" and "14:02", with the year only when it isn't this one; spans as "18 min".
// Instants a text names as time marks, and Notifications', are worded here in the browser's time zone.

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const DAY_IN_YEAR = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

export function dayOf(isoTime: string, now: Date = new Date()): string {
  const time = new Date(isoTime);
  return (time.getFullYear() === now.getFullYear() ? DAY : DAY_IN_YEAR).format(time);
}

/** "22 Dec 2026", with the year even when it is this one. */
export function dayInYearOf(isoTime: string): string {
  return DAY_IN_YEAR.format(new Date(isoTime));
}

/** "Tue 22 Dec", with the year only when it isn't this one. */
export function weekdayOf(isoTime: string, now: Date = new Date()): string {
  const weekday = new Date(isoTime).toLocaleDateString("en-GB", { weekday: "short" });
  return `${weekday} ${dayOf(isoTime, now)}`;
}

export function dayAndClockOf(isoTime: string, now: Date = new Date()): string {
  return `${dayOf(isoTime, now)}, ${CLOCK.format(new Date(isoTime))}`;
}

export function clockOf(isoTime: string): string {
  return CLOCK.format(new Date(isoTime));
}

export function sameDay(first: Date | string, second: Date | string): boolean {
  return new Date(first).toDateString() === new Date(second).toDateString();
}

/** "Today", "Yesterday", and "25 Oct" before. */
export function dayLineWords(isoTime: string, now: Date = new Date()): string {
  if (sameDay(isoTime, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  return sameDay(isoTime, yesterday) ? "Yesterday" : dayOf(isoTime, now);
}

/** "14:02" today, "25 Oct, 14:02" before. */
export function momentWords(isoTime: string, now: Date = new Date()): string {
  return sameDay(isoTime, now) ? clockOf(isoTime) : dayAndClockOf(isoTime, now);
}

/** "18 min", "1h 10 min"; under a minute as "<1 min". */
export function durationWords(milliseconds: number): string {
  const minutes = Math.round(milliseconds / 60_000);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 60)}h ${rest} min`;
}

/** As short as the rail's columns need: "18m", "1h 10m"; under a minute "40s". */
export function shortDurationWords(milliseconds: number): string {
  const minutes = Math.round(milliseconds / 60_000);
  if (minutes < 1) return `${Math.max(1, Math.round(milliseconds / 1000))}s`;
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** The time of day, and the day too when `isoTime` falls on another day than `now`. */
function namedTime(
  isoTime: string,
  now: Date,
  timeZone: string | undefined,
): { readonly clock: string; readonly day: string | undefined } {
  const at = new Date(isoTime);
  const clock = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(at);
  const dayWithYear = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  });
  if (dayWithYear.format(at) === dayWithYear.format(now)) return { clock, day: undefined };
  const day = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(at);
  return { clock, day: day.replace(",", "") };
}

/**
 * "17:10" on the reader's day, "Tue 17 Nov 17:10" on another, in the browser's time zone unless
 * `timeZone` names another.
 */
export function namedTimeWords(isoTime: string, now: Date = new Date(), timeZone?: string): string {
  const { clock, day } = namedTime(isoTime, now, timeZone);
  return day === undefined ? clock : `${day} ${clock}`;
}

/**
 * A text with each time mark its writer left in it worded in the browser's time zone, as the
 * mark's form asks: "14:30" or "at 14:30" on the reader's day, "Thu 5 Nov 14:30" or "on Thu 5 Nov
 * at 14:30" on another. A text with no mark shows as it is.
 */
export function timeMarkWords(text: string, now: Date = new Date(), timeZone?: string): string {
  return withTimeMarksWorded(text, (instant, form) => {
    const { clock, day } = namedTime(instant, now, timeZone);
    if (form === "short") return day === undefined ? clock : `${day} ${clock}`;
    return day === undefined ? `at ${clock}` : `on ${day} at ${clock}`;
  });
}
