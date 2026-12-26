import type {
  BackgroundError,
  BackgroundRunState,
  RecentRuns,
  RunWork,
  ToolRun,
  WholeToolRun,
} from "../domain/background-run.js";
import type { BackgroundPart } from "../domain/declaration.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import type { RecordPlace } from "../domain/tool-create.js";
import type { OfficeEvent } from "../domain/tool-event.js";

/** A tool with events that wait, and when its last run started. */
export interface WaitingTool {
  readonly toolId: string;
  readonly lastStartedAt: Date | null;
}

export interface RunToStart {
  readonly id: string;
  readonly toolId: string;
  readonly at: Date;
}

/** A run as it starts, with what it was given, in order. */
export interface StartedRun {
  readonly tool: ShelfTool;
  readonly version: number;
  readonly background: BackgroundPart;
  readonly events: readonly OfficeEvent[];
}

export interface EndedRun {
  readonly state: Exclude<BackgroundRunState, "running" | "cut">;
  readonly at: Date;
  readonly error: BackgroundError | null;
  readonly work: RunWork;
}

export interface RunningTool {
  readonly runId: string;
  readonly toolId: string;
  readonly name: string;
  readonly startedAt: Date;
}

/** The events that wait for the tools' background parts, and their runs (spec §2.19, "Runs"). */
export abstract class BackgroundRepository {
  /** Keeps the event for the tool's next run while its background part may run; past the limit the oldest go. */
  abstract keep(toolId: string, event: OfficeEvent): Promise<void>;

  /**
   * Keeps one `schedule.due` for each tool whose next due time has come, standing for every one that
   * came by `now`, and moves its next due time on. Answers those tools.
   */
  abstract keepDueTimes(now: Date): Promise<readonly string[]>;

  /** Counts an event the tool isn't told of as it caused it. */
  abstract countLeftOut(toolId: string): Promise<void>;

  /** The tools with events that wait, that of the oldest first. */
  abstract waiting(): Promise<readonly WaitingTool[]>;

  /**
   * Starts a run with every event that waits for the tool, dropping those that may no
   * longer start one, each kind by its own access; undefined when none is left.
   */
  abstract start(run: RunToStart): Promise<StartedRun | undefined>;

  /** Takes back a start that came to nothing, as if it never was: its events wait again. */
  abstract takeBack(runId: string): Promise<void>;

  /**
   * Ends the run, and its events by how it ended: gone after `done` and `switched-off`, given once
   * more after `failed`, then skipped, and given again after `stopped-by-alarm` as if never given.
   */
  abstract end(runId: string, ended: EndedRun): Promise<void>;

  /** Ends a run nobody carries out any more as `cut`, its events given once more, if it still runs. */
  abstract cut(runId: string, at: Date): Promise<void>;

  /** Cuts the runs an earlier start of The Office left. */
  abstract cutRunning(at: Date): Promise<void>;

  /** Drops what waits for the tool: its due times, or every other event. */
  abstract dropWaiting(toolId: string, which: "due-times" | "events"): Promise<void>;

  /** How its last runs went, of those started after `since` where it is given. */
  abstract recent(toolId: string, hourBefore: Date, since: Date | null): Promise<RecentRuns>;

  abstract running(): Promise<readonly RunningTool[]>;

  /** The tool's runs, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolRun[]>;

  abstract run(toolId: string, runId: string): Promise<WholeToolRun | undefined>;

  abstract deleteRunsBefore(time: Date): Promise<void>;
}
