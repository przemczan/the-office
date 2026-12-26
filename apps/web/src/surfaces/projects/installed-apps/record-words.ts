import type {
  Approver,
  OperationEntry,
  RecordAuthor,
  RecordEntry,
  RecordShows,
  RunEnding,
  RunningChange,
} from "@the-office/contracts";
import type { AlertProps } from "@the-office/ui";
import type { UserNamer } from "../../../shell/use-user-name.ts";
import { operationLabel } from "./installed-app-words.ts";

export const RECORD_SHOWS: readonly { readonly value: RecordShows; readonly label: string }[] = [
  { value: "all", label: "All" },
  { value: "changes", label: "Changes" },
  { value: "any-command", label: "Any command" },
  { value: "status-and-logs", label: "Status and logs" },
  { value: "settings", label: "Settings" },
];

interface ResultBadge {
  readonly tone: NonNullable<AlertProps["tone"]>;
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

const CONNECTION_LOST: ResultBadge = { tone: "warning", label: "Connection lost" };

/** How a run stands; `runningChange` is its app's, which knows whether The Office can follow it. */
export function resultBadge(
  { id, ending }: Pick<OperationEntry, "id" | "ending">,
  runningChange: RunningChange | null = null,
): ResultBadge {
  if (ending !== null) return ENDING_BADGES[ending];
  return runningChange?.runId === id && runningChange.connectionLost !== null
    ? CONNECTION_LOST
    : { tone: "info", label: "Running" };
}

/** A line of the record: one entry, or The Office's own Status readings in a row. */
export type RecordLine =
  | { readonly kind: "entry"; readonly entry: RecordEntry }
  | { readonly kind: "readings"; readonly entries: readonly OperationEntry[] };

/** Folds The Office's own Status readings, and one Shelf tool's readings, that follow one another into one line. */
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
    if (isFoldedReading(entry)) {
      if (readings[0] && !isSameReader(readings[0].by, entry.by)) settle();
      readings.push(entry);
      continue;
    }
    settle();
    lines.push({ kind: "entry", entry });
  }
  settle();
  return lines;
}

function isFoldedReading(entry: RecordEntry): entry is OperationEntry {
  if (entry.kind !== "operation") return false;
  return entry.by.kind === "tool" || (entry.operation === "status" && entry.by.kind === "office");
}

function isSameReader(one: RecordAuthor, other: RecordAuthor): boolean {
  if (one.kind === "tool" && other.kind === "tool") return one.toolId === other.toolId;
  return one.kind === other.kind;
}

/** What folded readings read: "Status", "Logs" or "Status and Logs". */
export function readingsLabel(entries: readonly OperationEntry[]): string {
  const operations = (["status", "logs"] as const).filter((each) =>
    entries.some(({ operation }) => operation === each),
  );
  return operations.map(operationLabel).join(" and ");
}

export function authorWords(by: RecordAuthor, userName: UserNamer): string {
  switch (by.kind) {
    case "user":
      return userName(by);
    case "office":
      return "The Office, as the page was open";
    case "tool":
      return `The tool ${by.name}`;
    case "person": {
      const where = by.taskId === null ? "in a chat" : "for a Task";
      const asked = by.askedBy ? `, asked by ${userName(by.askedBy, "you")}` : "";
      return `${by.name}, ${where}${asked}`;
    }
  }
}

/** Who started a run, within a sentence: "you", "Ann Lee", "Dwight", "the tool App watch". */
export function starterWords(by: RecordAuthor, userName: UserNamer): string {
  if (by.kind === "user") return userName(by, "you");
  if (by.kind === "tool") return `the tool ${by.name}`;
  return by.kind === "office" ? "The Office" : by.name;
}

/** Who did it, who approved it and who skipped its backup. */
export function byWords(entry: RecordEntry, userName: UserNamer): string {
  const parts = [authorWords(entry.by, userName)];
  if (entry.kind === "setting") {
    if (entry.proposedBy !== null) parts.push(`proposed by ${entry.proposedBy}`);
  } else {
    if (entry.approvedBy) parts.push(`approved by ${approverWords(entry.approvedBy, userName)}`);
    if (entry.backupSkippedBy) {
      parts.push(`backup skipped by ${userName(entry.backupSkippedBy, "you")}`);
    }
  }
  return parts.join(" · ");
}

/** Whether the command was never run: it couldn't start, or the call was refused. */
export function neverRan({ ending }: Pick<OperationEntry, "ending">): boolean {
  return ending === "did-not-start" || ending === "refused";
}

function approverWords(approver: Approver, userName: UserNamer): string {
  return approver.kind === "user" ? userName(approver, "you") : approver.name;
}

/** "1.14.1 → 1.14.2", or "still 1.14.2"; undefined until both are read. */
export function versionChangeWords({
  versionBefore,
  versionAfter,
}: Pick<OperationEntry, "versionBefore" | "versionAfter">): string | undefined {
  if (versionBefore === null || versionAfter === null) return undefined;
  return versionBefore === versionAfter
    ? `still ${versionAfter}`
    : `${versionBefore} → ${versionAfter}`;
}

/** "Update · 1.14.1 → 1.14.2", "Back up, before the update · exit code 1". */
export function runTitle(entry: OperationEntry): string {
  const { exitCode } = entry;
  return [
    entry.updateRunId === null
      ? operationLabel(entry.operation)
      : `${operationLabel(entry.operation)}, before the update`,
    versionChangeWords(entry),
    exitCode === null || exitCode === 0 ? undefined : `exit code ${exitCode}`,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}
