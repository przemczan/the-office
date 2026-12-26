import type { RunAs, RunKind } from "./operations.js";
import type { UserMention } from "./server.js";

/** A Shelf tool that read an app, by its name as it was then. */
export interface ReadingTool {
  readonly id: string;
  readonly name: string;
}

/** Who did what an entry says: a user, a person (their Agent), a Shelf tool, or The Office's own reading. */
export type RecordAuthor =
  | ({ readonly kind: "user" } & UserMention)
  | {
      readonly kind: "person";
      readonly roleKey: string;
      readonly name: string;
      readonly threadId: string | null;
      readonly taskId: string | null;
      readonly askedBy: UserMention | null;
    }
  | { readonly kind: "tool"; readonly toolId: string; readonly name: string }
  | { readonly kind: "office" };

/** The author as a sentence names them: "Ann Lee", "Dwight", "The tool App watch". */
export function authorName(by: RecordAuthor): string {
  switch (by.kind) {
    case "office":
      return "The Office";
    case "tool":
      return `The tool ${by.name}`;
    default:
      return by.name;
  }
}

/** Who approved an Agent's call: a user, or a person their Role card says to consult. */
export type Approver =
  | ({ readonly kind: "user" } & UserMention)
  | { readonly kind: "person"; readonly roleKey: string; readonly name: string };

/** How a run ended (spec §2.18, "Changing an app"); a look cut off did not finish. */
export type RunEnding =
  "succeeded" | "failed" | "did-not-start" | "did-not-finish" | "not-known" | "refused";

interface EntryBase {
  readonly id: string;
  readonly installedAppId: string;
  readonly at: Date;
  readonly by: RecordAuthor;
}

export interface OperationEntry extends EntryBase {
  readonly kind: "operation";
  readonly operation: RunKind;
  /** Why the Agent ran any command, in its own words; null for an operation. */
  readonly why: string | null;
  readonly commandLine: string;
  readonly runAs: RunAs;
  /** Null while it runs, as `ending` is. */
  readonly endedAt: Date | null;
  readonly ending: RunEnding | null;
  readonly reason: string | null;
  readonly exitCode: number | null;
  readonly approvedBy: Approver | null;
  readonly backupSkippedBy: UserMention | null;
  readonly versionBefore: string | null;
  readonly versionAfter: string | null;
  /** An update's backup before it, and a backup's update after it. */
  readonly backupRunId: string | null;
  readonly updateRunId: string | null;
  /** Masked before it came here; null once no longer kept, or when nothing ran. */
  readonly output: string | null;
  readonly cutBytes: number;
}

export interface SettingEntry extends EntryBase {
  readonly kind: "setting";
  readonly what: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly proposedBy: string | null;
}

/** An entry of an Installed app's record (spec §2.18, "The record"). */
export type RecordEntry = OperationEntry | SettingEntry;

/** The newest Status or Logs of an app, as its page shows it. */
export interface NewestReading {
  /** The newest that ran to its end, its output kept; undefined before the first. */
  readonly run: OperationEntry | undefined;
  /** Why the one asked for after it didn't start or finish; undefined when none was. */
  readonly failure: { readonly at: Date; readonly reason: string } | undefined;
}

/** What the record is narrowed by. */
export type RecordShows = "all" | "changes" | "any-command" | "status-and-logs" | "settings";

/** An entry as a list shows it: whether its output is kept, not the output. */
export type ListedEntry =
  (Omit<OperationEntry, "output" | "cutBytes"> & { readonly hasOutput: boolean }) | SettingEntry;

const DAY_MS = 24 * 60 * 60_000;

/** Entries of Status and Logs. */
export const LOOKS_KEPT_MS = 30 * DAY_MS;
/** The output of the entries that stay. */
export const OUTPUT_KEPT_MS = 90 * DAY_MS;

const QUESTION = /\[y\/n\]|\(y(?:es)?\/no?\)|no terminal|not a (?:tty|terminal)|no tty/i;
const LINES_A_QUESTION_ENDS = 5;

/** The hint a failed run gets when its last lines look like a question; undefined otherwise. */
export function questionHintFor(output: string): string | undefined {
  const lastLines = output.trimEnd().split("\n").slice(-LINES_A_QUESTION_ENDS).join("\n");
  return QUESTION.test(lastLines)
    ? "It seems to have asked a question. Commands run without a terminal: add the option that answers it, such as --yes."
    : undefined;
}
