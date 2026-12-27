import { FAILED_RUNS_IN_A_ROW, RUNS_AN_HOUR } from "./background-limits.js";
import type { BackgroundStopReason } from "./shelf-tool.js";
import type { ToolEvent } from "./tool-event.js";
import type { SecretCount } from "./tool-secret.js";

/** How a background run stands: `cut` by a restart of The Office, `switched-off` with its tool or access. */
export type BackgroundRunState =
  "running" | "done" | "failed" | "stopped-by-alarm" | "switched-off" | "cut";

/** What a run failed on, with the tool's file and line where the error names one. */
export interface BackgroundError {
  readonly message: string;
  readonly file: string | null;
  readonly line: number | null;
}

/** An event as a run was given it, as JSON; `tries` counts the runs given it so far, this one included. */
export type RunEvent = Omit<ToolEvent, "at"> & { readonly at: string; readonly tries: number };

/** What a tool may read of The Office, as a run counts the records. */
export type ReadKind =
  "projects" | "tasks" | "initiatives" | "roadmaps" | "ideas" | "threads" | "attachments" | "stats";
export type ReadCounts = Readonly<Partial<Record<ReadKind, number>>>;

/** How often a run read one repository on GitHub, by its `owner/name`. */
export interface RepositoryCount {
  readonly name: string;
  readonly reads: number;
}

/** How often a run read one Installed app, its status and its logs together. */
export interface InstalledAppCount {
  readonly name: string;
  /** Its Project's name, as two Projects may each have an app of one name. */
  readonly project: string;
  readonly reads: number;
}

/** A run's requests to one site, or one device of the home network. */
export interface RequestCount {
  readonly site: string;
  readonly requests: number;
  /** Sent and received together. */
  readonly bytes: number;
  readonly failed: number;
  /** Those of the failed ones refused as the tool didn't name the site; a run saved before has none. */
  readonly refused?: number;
}

/** How many files a tool wrote, moved and deleted in its own folder. */
export interface FileCounts {
  readonly written: number;
  readonly moved: number;
  readonly deleted: number;
}

export const NO_FILE_CHANGES: FileCounts = { written: 0, moved: 0, deleted: 0 };

/** What a run did, told as it ended. */
export interface RunWork {
  /** The lines kept of what it logged; `logLinesLeftOut` more are past the limit. */
  readonly log: readonly string[];
  readonly logLinesLeftOut: number;
  readonly reads: ReadCounts;
  readonly repositories: readonly RepositoryCount[];
  readonly installedApps: readonly InstalledAppCount[];
  readonly requests: readonly RequestCount[];
  readonly secrets: readonly SecretCount[];
  readonly files: FileCounts;
}

/** A background run in a tool's record. */
export interface ToolRun extends Omit<RunWork, "log"> {
  readonly id: string;
  readonly toolId: string;
  readonly version: number;
  readonly state: BackgroundRunState;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
  /** In the order given; in a list of runs only the first `LISTED_EVENTS`. */
  readonly events: readonly RunEvent[];
  readonly eventCount: number;
  readonly error: BackgroundError | null;
  readonly logLines: number;
  /** Its events that are never given again, as it was the last of their tries. */
  readonly eventsSkipped: number;
  /** The events before it that were dropped, as too many waited. */
  readonly eventsDropped: number;
  /** The events before it the tool wasn't told of, as it caused them itself. */
  readonly eventsLeftOut: number;
}

export type WholeToolRun = ToolRun & Pick<RunWork, "log">;

/** How a tool's last runs went, for whether to stop its background part. */
export interface RecentRuns {
  readonly failedInARow: number;
  readonly withinTheHour: number;
}

export const LISTED_EVENTS = 20;

/** Why the background part is stopped after a run, or undefined to go on (spec §2.19, "When it is stopped"). */
export function stopAfter({
  failedInARow,
  withinTheHour,
}: RecentRuns): BackgroundStopReason | undefined {
  if (failedInARow >= FAILED_RUNS_IN_A_ROW) return "failing";
  return withinTheHour >= RUNS_AN_HOUR ? "too-often" : undefined;
}

/** The text as Postgres takes it, which refuses a NUL and half of a surrogate pair. */
export function storableText(text: string): string {
  return text.replaceAll("\0", "\uFFFD").replaceAll(/\p{Surrogate}/gu, "\uFFFD");
}
