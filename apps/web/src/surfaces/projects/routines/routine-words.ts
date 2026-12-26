import type { Routine, RoutinePublishing } from "@the-office/contracts";
import { clockOf, dayAndClockOf, sameDay } from "../../../shell/time.ts";
import type { CapReading } from "../../../shell/usage-cap/cap-readings.ts";

export const NO_ROUTINES =
  "No Routines yet. Add one for work that comes back, such as dependency updates every Monday or a monthly check of the docs.";
export const ROUTINES_NOTE =
  "Tasks that start on a schedule. Each one waits for its own usage cap, so it never takes tokens from work you started.";
export const READ_THEN_CONFIRM =
  "Read the Plan and the Definition of Done below, then confirm them. Nobody plans its Tasks after that.";
export const AUTO_MODE_ON_NOTE =
  "A person answers Decisions in your place; critical ones still reach you.";

export const NO_ENGINE =
  "No Stage of its Pipeline has an engine now: it runs no Agent, or nobody is in their Role.";

export const PUBLISHING_WORDS: Readonly<Record<RoutinePublishing, string>> = {
  "waits-for-you": "Waits for you",
  "on-its-own": "Publishes on its own",
};

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short" });

/** "Mon 14 Dec, 06:00", in the reader's time zone. */
export function weekdayMomentWords(isoTime: string, now: Date = new Date()): string {
  return `${WEEKDAY.format(new Date(isoTime))} ${dayAndClockOf(isoTime, now)}`;
}

/** "today, 13:00", "tomorrow, 06:00", and "Mon 14 Dec, 06:00" after. */
export function dueWords(isoTime: string, now: Date = new Date()): string {
  if (sameDay(isoTime, now)) return `today, ${clockOf(isoTime)}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(isoTime, tomorrow)) return `tomorrow, ${clockOf(isoTime)}`;
  return weekdayMomentWords(isoTime, now);
}

/** "Next Mon 14 Dec, 06:00", or "Off". */
export function nextDueLine({ nextDue }: Pick<Routine, "nextDue">, now?: Date): string {
  const [next] = nextDue;
  return next === undefined ? "Off" : `Next ${dueWords(next, now)}`;
}

/** Whether it has no Plan or no Definition of Done, without which it can't be confirmed. */
export function lacksWhatConfirmCovers({
  plan,
  definitionOfDone,
}: Pick<Routine, "plan" | "definitionOfDone">): boolean {
  return plan === "" || definitionOfDone.length === 0;
}

/** "Past the cap" from the cap on, as a Task waits at or over it. */
export function capStandingWords({ used, cap }: CapReading): string {
  if (used === null) return "Not read yet";
  return used >= cap ? "Past the cap" : "Under the cap";
}

/** The Overview's Routines tile, with none and with more than it shows. */
export const NO_ROUTINES_TILE =
  "No Routines yet: work that comes back, such as dependency updates every Monday.";

export function moreUnderRoutinesWords(count: number): string {
  return `${count} more under Routines`;
}

/** The Routines by when they are next due, those that are Off last; each kept in its order otherwise. */
export function nextDueFirst(routines: readonly Routine[]): Routine[] {
  return routines.toSorted((one, other) => dueAt(one) - dueAt(other));
}

function dueAt({ nextDue: [next] }: Routine): number {
  return next === undefined ? Number.MAX_VALUE : Date.parse(next);
}
