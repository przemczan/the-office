import type { FilesSpaceChange, FilesSpaceHistoryEntry } from "@the-office/contracts";
import { parentPathOf } from "../files-spaces-words.ts";

// The History tab's entries as it shows them (spec screens/files-spaces.md, "History tab"): under a
// heading per day, and an entry of several files folded into one line ("uploaded 3 files to Specs").

/** One line of the History: a change, or several of the same change folded together, newest first. */
export interface HistoryLine {
  /** The first change's id, unique in the list. */
  readonly key: number;
  readonly change: FilesSpaceChange;
  /** The newest of its changes, whose who, who asked and time the line shows. */
  readonly first: FilesSpaceHistoryEntry;
  /** Every change it holds, newest first: one unless folded. */
  readonly entries: readonly FilesSpaceHistoryEntry[];
}

/** A day's lines, under its heading. */
export interface HistoryDay {
  /** The newest change's time that day, for the heading's words. */
  readonly at: string;
  readonly lines: readonly HistoryLine[];
}

/** Changes of the whole Files space, or of a name alone, which never fold. */
const NEVER_FOLDED: ReadonlySet<FilesSpaceChange> = new Set([
  "rename",
  "bin-emptied",
  "storage-changed",
]);

/**
 * The longest gap between two changes of one line. The History carries no id for the action a
 * change was part of, so an action's changes are known by being written moments apart.
 */
const FOLD_GAP_MS = 5 * 60 * 1000;

/**
 * The folder a change lands in, which entries share to fold: a move's or copy's target, any other
 * change's own folder.
 */
export function foldFolderOf(entry: FilesSpaceHistoryEntry): string | undefined {
  const path = entry.change === "move" || entry.change === "copy" ? entry.toPath : entry.path;
  return path === null ? undefined : parentPathOf(path);
}

/**
 * Whether `entry` folds into `line`: the same change of another file or folder, by the same person
 * for the same work, into the same folder, moments after the line's previous change on the same day.
 */
function foldsInto(line: HistoryLine, entry: FilesSpaceHistoryEntry): boolean {
  const { first, entries } = line;
  if (NEVER_FOLDED.has(entry.change) || entry.entryId === null) return false;
  if (entries.some(({ entryId }) => entryId === entry.entryId)) return false;
  if (entry.change !== first.change || entry.by !== first.by) return false;
  const previous = entries.at(-1) ?? first;
  if (Math.abs(Date.parse(previous.at) - Date.parse(entry.at)) > FOLD_GAP_MS) return false;
  if (entry.askedBy?.kind !== first.askedBy?.kind || entry.askedBy?.id !== first.askedBy?.id) {
    return false;
  }
  if (dayKey(entry.at) !== dayKey(first.at)) return false;
  // A move or copy folds only from one folder to one folder, in one Files space.
  if (entry.toFilesSpaceId !== first.toFilesSpaceId) return false;
  if (
    (entry.change === "move" || entry.change === "copy") &&
    parentPathOf(entry.path ?? "") !== parentPathOf(first.path ?? "")
  ) {
    return false;
  }
  return foldFolderOf(entry) === foldFolderOf(first);
}

/** The entries, newest first as the service answers them, folded and under their days. */
export function foldHistory(entries: readonly FilesSpaceHistoryEntry[]): readonly HistoryDay[] {
  const days: { at: string; lines: HistoryLine[] }[] = [];
  for (const entry of entries) {
    const day = days.at(-1);
    if (day === undefined || dayKey(day.at) !== dayKey(entry.at)) {
      days.push({ at: entry.at, lines: [lineOf(entry)] });
      continue;
    }
    const last = day.lines.at(-1);
    if (last !== undefined && foldsInto(last, entry)) {
      day.lines[day.lines.length - 1] = { ...last, entries: [...last.entries, entry] };
    } else {
      day.lines.push(lineOf(entry));
    }
  }
  return days;
}

/** Every line of the days, in their order. */
export function linesOf(days: readonly HistoryDay[]): readonly HistoryLine[] {
  return days.flatMap(({ lines }) => lines);
}

function lineOf(entry: FilesSpaceHistoryEntry): HistoryLine {
  return { key: entry.id, change: entry.change, first: entry, entries: [entry] };
}

/** The local day of a time, as the headings split them. */
function dayKey(isoTime: string): string {
  return new Date(isoTime).toDateString();
}
