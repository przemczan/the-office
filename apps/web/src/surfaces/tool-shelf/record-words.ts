import {
  SHELF_TOOL_OTHER_SITES,
  type ShelfToolFileCounts,
  type ShelfToolRecordCreate,
  type ShelfToolRecordEntry,
} from "@the-office/contracts";
import { MENTION_KINDS } from "../../shell/mentions/mention-words.ts";
import { momentWords, sameDay } from "../../shell/time.ts";
import { runLine, runTitle } from "./run-words.ts";

export const RECORD_NAMES = { idea: "Idea", task: "Task" } as const;

/** What happened, as "Created the Task “Update vite”". */
export function entryTitle(entry: ShelfToolRecordEntry): string {
  if (entry.kind === "run") return runTitle(entry);
  if (entry.kind === "refused-site") {
    return entry.site === SHELF_TOOL_OTHER_SITES
      ? "Refused: other sites it didn't name"
      : `Refused: ${entry.site}, a site it didn't name`;
  }
  if (entry.kind === "files") return "Changed its files";
  if (entry.kind === "secret") return `Used the secret ${entry.name} for ${entry.site}`;
  if (entry.kind === "notification") return `Told everyone “${entry.text}”`;
  const { record, title, state } = entry;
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
  if (entry.kind === "run") return runLine(entry);
  if (entry.kind === "refused-site" || entry.kind === "secret") {
    return [`Version ${entry.version}, open by ${entry.openedBy}.`, timesWords(entry)]
      .filter((words) => words !== undefined)
      .join(" ");
  }
  if (entry.kind === "files") {
    return `${fileCountWords(entry.files)}. Version ${entry.version}, open by ${entry.openedBy}`;
  }
  if (entry.kind === "notification") return whereWords(entry);
  const { state, answered, refusal } = entry;
  if (state === "asked") return NOT_ANSWERED;
  if (state === "refused") {
    return [refusal, timesWords(entry)].filter((words) => words !== undefined).join(" ");
  }
  if (answered)
    return state === "declined" ? `Declined by ${answered.by}` : `Allowed by ${answered.by}`;
  return whereWords(entry);
}

function whereWords({
  version,
  openedBy,
}: Pick<ShelfToolRecordCreate, "version" | "openedBy">): string {
  return `Version ${version}, ${openedBy === null ? "in the background" : `open by ${openedBy}`}`;
}

/** "3 written, 1 deleted", without what counts none. */
export function fileCountWords({ written, moved, deleted }: ShelfToolFileCounts): string {
  return [
    { count: written, words: "written" },
    { count: moved, words: "moved" },
    { count: deleted, words: "deleted" },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, words }) => `${count} ${words}`)
    .join(", ");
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
export function timesWords({ times }: { readonly times: number }): string | undefined {
  return times > 1 ? `${times} times.` : undefined;
}

export function entryIcon(entry: ShelfToolRecordEntry): string {
  if (entry.kind === "run") return "zap";
  if (entry.kind === "refused-site") return "ban";
  if (entry.kind === "files") return "folder";
  if (entry.kind === "secret") return "key";
  if (entry.kind === "notification") return "bell";
  switch (entry.state) {
    case "created":
      return MENTION_KINDS[entry.record].icon;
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
