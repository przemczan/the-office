import type {
  OperationEntry,
  RecordAuthor,
  RecordEntry,
  RecordShows,
  RunEnding,
} from "@the-office/contracts";
import type { BadgeProps } from "@the-office/ui";
import type { UserNamer } from "../../../shell/use-user-name.ts";
import { operationLabel } from "./installed-app-words.ts";

export const RECORD_SHOWS: readonly { readonly value: RecordShows; readonly label: string }[] = [
  { value: "all", label: "All" },
  { value: "changes", label: "Changes" },
  { value: "status-and-logs", label: "Status and logs" },
  { value: "settings", label: "Settings" },
];

interface ResultBadge {
  readonly tone: NonNullable<BadgeProps["tone"]>;
  readonly label: string;
}

const ENDING_BADGES: Readonly<Record<RunEnding, ResultBadge>> = {
  succeeded: { tone: "success", label: "Succeeded" },
  failed: { tone: "danger", label: "Failed" },
  "did-not-start": { tone: "neutral", label: "Didn't start" },
  "did-not-finish": { tone: "warning", label: "Didn't finish" },
  "not-known": { tone: "warning", label: "Not known" },
  refused: { tone: "neutral", label: "Refused" },
};

export function resultBadge(ending: RunEnding | null): ResultBadge {
  return ending === null ? { tone: "info", label: "Running" } : ENDING_BADGES[ending];
}

/** A line of the record: one entry, or The Office's own Status readings in a row. */
export type RecordLine =
  | { readonly kind: "entry"; readonly entry: RecordEntry }
  | { readonly kind: "readings"; readonly entries: readonly OperationEntry[] };

/** Folds The Office's own Status readings that follow one another, two or more, into one line. */
export function recordLinesOf(entries: readonly RecordEntry[]): RecordLine[] {
  const lines: RecordLine[] = [];
  let readings: OperationEntry[] = [];
  const settle = (): void => {
    const [only] = readings;
    if (only === undefined) return;
    lines.push(
      readings.length === 1
        ? { kind: "entry", entry: only }
        : { kind: "readings", entries: readings },
    );
    readings = [];
  };
  for (const entry of entries) {
    if (isOwnReading(entry)) {
      readings.push(entry);
      continue;
    }
    settle();
    lines.push({ kind: "entry", entry });
  }
  settle();
  return lines;
}

function isOwnReading(entry: RecordEntry): entry is OperationEntry {
  return entry.kind === "operation" && entry.operation === "status" && entry.by.kind === "office";
}

export function authorWords(by: RecordAuthor, userName: UserNamer): string {
  switch (by.kind) {
    case "user":
      return userName(by);
    case "office":
      return "The Office, as the page was open";
    case "person": {
      const where = by.taskId === null ? "in a chat" : "for a Task";
      const asked = by.askedBy ? `, asked by ${userName(by.askedBy, "you")}` : "";
      return `${by.name}, ${where}${asked}`;
    }
  }
}

/** Who did it, who approved it and who skipped its backup. */
export function byWords(entry: RecordEntry, userName: UserNamer): string {
  const parts = [authorWords(entry.by, userName)];
  if (entry.kind === "setting") {
    if (entry.proposedBy !== null) parts.push(`proposed by ${entry.proposedBy}`);
  } else {
    if (entry.approvedBy) parts.push(`approved by ${userName(entry.approvedBy, "you")}`);
    if (entry.backupSkippedBy) {
      parts.push(`backup skipped by ${userName(entry.backupSkippedBy, "you")}`);
    }
  }
  return parts.join(" · ");
}

/** "Update · 1.14.1 → 1.14.2", "Status · exit code 1". */
export function runTitle(entry: OperationEntry): string {
  const title = operationLabel(entry.operation);
  const { versionBefore, versionAfter, exitCode } = entry;
  if (versionBefore !== null && versionAfter !== null) {
    return versionBefore === versionAfter
      ? `${title} · still ${versionAfter}`
      : `${title} · ${versionBefore} → ${versionAfter}`;
  }
  return exitCode === null || exitCode === 0 ? title : `${title} · exit code ${exitCode}`;
}
