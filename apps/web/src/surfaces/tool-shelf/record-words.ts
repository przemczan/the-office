import type { ShelfToolRecordCreate, ShelfToolRecordEntry } from "@the-office/contracts";
import { MENTION_KINDS } from "../../shell/mentions/mention-words.ts";
import { momentWords, sameDay } from "../../shell/time.ts";

export const RECORD_NAMES = { idea: "Idea", task: "Task" } as const;

/** What happened, as "Created the Task “Update vite”". */
export function entryTitle({ record, title, state }: ShelfToolRecordEntry): string {
  const name = RECORD_NAMES[record];
  // A refused one may have had none.
  const named = title.trim() === "" ? `${name} with no title` : `${name} “${title}”`;
  switch (state) {
    case "created":
      return `Created the ${named}`;
    case "asked":
    case "declined":
      return `Asked to create the ${named}`;
    case "refused":
      return `Refused: the ${named}`;
  }
}

/** The line under it: who answered, or why it was refused. */
export function entryLine(entry: ShelfToolRecordEntry): string {
  const { state, answered, openedBy, version, refusal } = entry;
  if (state === "asked") return NOT_ANSWERED;
  if (state === "refused") {
    return [refusal, timesWords(entry)].filter((words) => words !== undefined).join(" ");
  }
  if (answered)
    return state === "declined" ? `Declined by ${answered.by}` : `Allowed by ${answered.by}`;
  return `Version ${version}, open by ${openedBy}`;
}

export const NOT_ANSWERED = "Not answered";

/** How the user answered it, when it was asked first. */
export function answerWords({ state, answered }: ShelfToolRecordCreate): string | undefined {
  if (state === "asked") return NOT_ANSWERED;
  if (!answered) return undefined;
  const how = state === "declined" ? "declined it" : "allowed it";
  return `${answered.by} ${how}, ${momentWords(answered.at)}`;
}

/** How often it was refused for the same reason, when more than once. */
export function timesWords({ times }: ShelfToolRecordCreate): string | undefined {
  return times > 1 ? `${times} times.` : undefined;
}

export function entryIcon({ record, state }: ShelfToolRecordEntry): string {
  switch (state) {
    case "created":
      return MENTION_KINDS[record].icon;
    case "asked":
      return "hourglass";
    case "declined":
      return "circle-x";
    case "refused":
      return "ban";
  }
}

/** The entries, newest first, under each day they happened on. */
export function entriesByDay(
  entries: readonly ShelfToolRecordEntry[],
): readonly (readonly [ShelfToolRecordEntry, ...ShelfToolRecordEntry[]])[] {
  const days: [ShelfToolRecordEntry, ...ShelfToolRecordEntry[]][] = [];
  for (const entry of entries) {
    const day = days.at(-1);
    if (day && sameDay(day[0].at, entry.at)) day.push(entry);
    else days.push([entry]);
  }
  return days;
}
