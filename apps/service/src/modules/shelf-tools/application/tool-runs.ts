import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { BETWEEN_STARTS_MS, RUNS_AT_ONCE } from "../domain/background-limits.js";
import { stopAfter, storableText } from "../domain/background-run.js";
import {
  ShelfToolBackgroundStopped,
  ShelfToolChanged,
  ShelfToolRecordChanged,
} from "../domain/shelf-tool-events.js";
import { runsInBackground, runsOnSchedule, runsWhileClosed } from "../domain/shelf-tool.js";
import { SCHEDULE_DUE } from "../domain/tool-event.js";
import { anHourBefore } from "../domain/tool-create.js";
import {
  BackgroundContainers,
  ContainersUnavailable,
  type BackgroundEnd,
} from "../ports/background-containers.js";
import {
  BackgroundRepository,
  type EndedRun,
  type RunningTool,
  type StartedRun,
} from "../ports/background-repository.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { RunOffice } from "./run-office.js";
import { ShelfTools } from "./shelf-tools.js";
import { ToolCalls } from "./tool-calls.js";

/** How long until a run no container could be started for is tried again. */
export const TRIED_AGAIN_MS = 60_000;
/** How long The Office's own stop waits for the containers to go; what is left goes at its next start. */
const STOPPING_MS = 5_000;

type StopReason = "stopped-by-alarm" | "switched-off";

/** A tool's one run, from before it may start to when its end is written. */
interface CurrentRun {
  readonly id: string;
  readonly stop: AbortController;
  /** Whether the tool's code may already run, which the softer ways of the alarm let end. */
  begun: boolean;
  /** What it was given: its due times, other events, or both, which stands until `start` tells. */
  given: { readonly dueTimes: boolean; readonly events: boolean };
  stoppedAs?: StopReason;
  over: Promise<void>;
}

/** What starts a tool's background part now. */
interface RunsOn {
  readonly onEvents: boolean;
  readonly onSchedule: boolean;
}

/** A tool whose runs wait, though it may run, and why. */
interface HeldBack {
  readonly why: string;
  readonly until: Date;
}

/**
 * Starts the tools' background parts for the events that wait, and ends them (spec §2.19, "Runs",
 * "When it is stopped", "The fire alarm and restarts"): one run a tool and a few at once, none under
 * the alarm, and none in a test instance.
 */
@Injectable()
export class ToolRuns implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ToolRuns.name);
  private readonly current = new Map<string, CurrentRun>();
  private readonly heldBack = new Map<string, HeldBack>();
  /** The tools whose image was seen to since they may run. */
  private readonly prepared = new Set<string>();
  /** The runs that broke off, each with its tool, whose end may not be written yet. */
  private readonly brokenOff = new Map<string, string>();
  /** Whether runs may start: once `begin` cleared up, until The Office stops. */
  private isOpen = false;
  private isStopping = false;
  /** Why nothing may start yet: what an earlier start of The Office left isn't cleared up. */
  private notBegunWhy: string | null = null;
  private looking: Promise<void> = Promise.resolve();
  private nextLook: Wait | undefined;

  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly shelf: ShelfTools,
    private readonly background: BackgroundRepository,
    private readonly containers: BackgroundContainers,
    private readonly calls: ToolCalls,
    private readonly alarm: OfficeAlarm,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(ShelfToolChanged, ({ toolId }) => this.toolChanged(toolId));
  }

  /**
   * Begins the runs as The Office starts: those its last stop cut give their events back, and their
   * containers are gone before the first new one starts.
   */
  async begin(): Promise<void> {
    if (this.testInstance.on) return;
    await this.background.cutRunning(this.schedule.now());
    await this.removeLeftovers();
  }

  /** The Office stops without waiting for a run: one it cuts is told so at the next start. */
  async onModuleDestroy(): Promise<void> {
    this.isOpen = false;
    this.isStopping = true;
    this.nextLook?.cancel();
    const runs = [...this.current.values()];
    for (const { stop } of runs) stop.abort();
    await Promise.race([
      Promise.all([this.looking, ...runs.map(({ over }) => over)]),
      new Promise((resolve) => {
        setTimeout(resolve, STOPPING_MS).unref();
      }),
    ]);
  }

  /** Starts what is due, now or once it is, without anybody waiting for it. */
  wake(): void {
    this.looking = this.looking
      .then(() => this.startDue())
      .catch((error: unknown) => {
        this.logger.error("Background runs weren't started", error);
        this.lookAgainAt(this.schedule.now().getTime() + TRIED_AGAIN_MS);
      });
  }

  /** The runs of now, for Activity. */
  running(): Promise<readonly RunningTool[]> {
    return this.background.running();
  }

  /** Why the tool's runs wait though it may run, such as Docker not answering. */
  waitsWhy(toolId: string): string | null {
    return this.heldBack.get(toolId)?.why ?? this.notBegunWhy;
  }

  /** Under ASAP every run stops at once; under the softer ways those that began end by themselves. */
  alarmSounded(asSoonAsPossible: boolean): void {
    for (const run of this.current.values()) {
      if (asSoonAsPossible || !run.begun) stopRun(run, "stopped-by-alarm");
    }
  }

  private async removeLeftovers(): Promise<void> {
    try {
      await this.containers.removeLeftovers();
    } catch (error) {
      if (this.isStopping) return;
      this.logger.warn(`Leftover background runs weren't removed: ${String(error)}`);
      this.notBegunWhy = error instanceof Error ? error.message : String(error);
      this.nextLook = this.schedule.once(
        "remove leftover background runs",
        new Date(this.schedule.now().getTime() + TRIED_AGAIN_MS),
        () => this.removeLeftovers(),
      );
      return;
    }
    if (this.isStopping) return;
    this.notBegunWhy = null;
    this.isOpen = true;
    this.wake();
  }

  private async toolChanged(toolId: string): Promise<void> {
    if (this.testInstance.on) return;
    const { onEvents, onSchedule } = await this.runsOn(toolId);
    const run = this.current.get(toolId);
    if (run) stopUnlessAllowed(run, { onEvents, onSchedule });
    if (!onEvents) await this.background.dropWaiting(toolId, "events");
    if (!onSchedule) await this.background.dropWaiting(toolId, "due-times");
    if (onEvents || onSchedule) {
      this.prepareOnce(toolId);
      this.wake();
      return;
    }
    this.prepared.delete(toolId);
    this.heldBack.delete(toolId);
  }

  private async runsOn(toolId: string): Promise<RunsOn> {
    const tool = await this.tools.find(toolId);
    return {
      onEvents: tool !== undefined && runsInBackground(tool),
      onSchedule: tool !== undefined && runsOnSchedule(tool),
    };
  }

  /** Fetches the image as a user allows the tool to run, so its first run needn't wait for it. */
  private prepareOnce(toolId: string): void {
    if (!this.isOpen || this.prepared.has(toolId)) return;
    this.prepared.add(toolId);
    this.containers
      .prepare()
      .catch((error: unknown) =>
        this.logger.warn(`The background runs' image isn't there yet: ${String(error)}`),
      );
  }

  private async startDue(): Promise<void> {
    if (!this.isOpen) return;
    await this.cutBrokenOff();
    if (await this.alarm.isOn()) return;
    const waiting = await this.background.waiting();
    const now = this.schedule.now().getTime();
    const later: number[] = [];
    for (const { toolId, lastStartedAt } of waiting) {
      if (this.current.has(toolId)) continue;
      const due = Math.max(
        lastStartedAt ? lastStartedAt.getTime() + BETWEEN_STARTS_MS : 0,
        this.heldBack.get(toolId)?.until.getTime() ?? 0,
      );
      if (due > now) later.push(due);
      else if (this.current.size < RUNS_AT_ONCE && this.isOpen) this.launch(toolId);
    }
    this.nextLook?.cancel();
    this.nextLook = undefined;
    if (later.length > 0) this.lookAgainAt(Math.min(...later));
  }

  private lookAgainAt(time: number): void {
    this.nextLook?.cancel();
    this.nextLook = undefined;
    if (!this.isOpen) return;
    this.nextLook = this.schedule.once("start background runs", new Date(time), async () => {
      this.wake();
      await this.looking;
    });
  }

  /** Ends the runs that broke off before their end was written, so none looks running for good. */
  private async cutBrokenOff(): Promise<void> {
    for (const [runId, toolId] of this.brokenOff) {
      await this.background.cut(runId, this.schedule.now());
      this.brokenOff.delete(runId);
      await this.events.publish(new ShelfToolRecordChanged(toolId));
    }
  }

  /** The run counts from here, so an alarm or a switch-off that comes as it starts finds it. */
  private launch(toolId: string): void {
    const run: CurrentRun = {
      id: randomUUID(),
      stop: new AbortController(),
      begun: false,
      given: { dueTimes: true, events: true },
      over: Promise.resolve(),
    };
    this.current.set(toolId, run);
    run.over = this.carryOut(toolId, run)
      .catch(async (error: unknown) => {
        if (!this.isOpen) return;
        this.logger.error("A background run broke off", error);
        this.brokenOff.set(run.id, toolId);
        await this.holdBack(toolId, "The Office couldn't run it.");
      })
      .finally(() => {
        this.current.delete(toolId);
        this.wake();
      });
  }

  private async carryOut(toolId: string, run: CurrentRun): Promise<void> {
    const { signal } = run.stop;
    if (await this.alarm.isOn()) return;
    try {
      await unlessAborted(this.containers.prepare(), signal);
    } catch (error) {
      if (!(error instanceof ContainersUnavailable)) throw error;
      return this.holdBack(toolId, error.message);
    }
    if (signal.aborted) return;
    run.begun = true;
    const at = this.schedule.now();
    const started = await this.background.start({ id: run.id, toolId, at });
    // Nothing waits any more, so nothing holds it back either.
    if (!started) return this.letGo(toolId);
    run.given = {
      dueTimes: started.events.some(({ kind }) => kind === SCHEDULE_DUE),
      events: started.events.some(({ kind }) => kind !== SCHEDULE_DUE),
    };
    // A switch-off that came before didn't know what the run was given.
    stopUnlessAllowed(run, await this.runsOn(toolId));
    await this.events.publish(new ShelfToolRecordChanged(toolId));
    await this.runStarted(run, started);
  }

  private async runStarted(run: CurrentRun, started: StartedRun): Promise<void> {
    const { tool, version, background, events } = started;
    const office = new RunOffice(this.calls, {
      toolId: tool.id,
      version,
      page: run.id,
      openedBy: null,
      causes: [...new Set(events.flatMap(({ causes }) => causes))],
    });
    let end: BackgroundEnd;
    try {
      end = await this.containers.run(
        {
          runId: run.id,
          files: await this.tools.files(tool.id, version),
          file: background.file,
          events: events.map(({ projectIds: _projectIds, causes: _causes, ...event }) => event),
        },
        office,
        run.stop.signal,
      );
    } catch (error) {
      if (!this.isOpen) return;
      await this.background.takeBack(run.id);
      await this.events.publish(new ShelfToolRecordChanged(tool.id));
      if (!(error instanceof ContainersUnavailable)) throw error;
      return this.holdBack(tool.id, error.message);
    }
    await this.letGo(tool.id);
    // A run The Office's own stop ended stays as it is: the next start tells it was cut.
    if (end.kind === "stopped" && !run.stoppedAs) return;
    const at = this.schedule.now();
    await this.background.end(run.id, { ...endingOf(end, run.stoppedAs), at, work: office.work });
    await this.events.publish(new ShelfToolRecordChanged(tool.id));
    await this.stopIfItMust(tool.id, at);
  }

  private async stopIfItMust(toolId: string, at: Date): Promise<void> {
    const tool = await this.tools.find(toolId);
    if (!tool || !runsWhileClosed(tool)) return;
    const why = stopAfter(
      await this.background.recent(toolId, anHourBefore(at), tool.backgroundResumedAt),
    );
    if (why === undefined) return;
    await this.shelf.stopBackground(toolId, why);
    await this.events.publish(new ShelfToolBackgroundStopped(toolId, tool.name, why));
  }

  private async holdBack(toolId: string, why: string): Promise<void> {
    const before = this.waitsWhy(toolId);
    const until = new Date(this.schedule.now().getTime() + TRIED_AGAIN_MS);
    this.heldBack.set(toolId, { why, until });
    if (before !== why) await this.events.publish(new ShelfToolChanged(toolId));
  }

  private async letGo(toolId: string): Promise<void> {
    if (this.heldBack.delete(toolId)) await this.events.publish(new ShelfToolChanged(toolId));
  }
}

/** Stops a run once nothing of what it was given may start the tool any more. */
function stopUnlessAllowed(run: CurrentRun, { onEvents, onSchedule }: RunsOn): void {
  if (!(onEvents && run.given.events) && !(onSchedule && run.given.dueTimes)) {
    stopRun(run, "switched-off");
  }
}

function stopRun(run: CurrentRun, as: StopReason): void {
  run.stoppedAs ??= as;
  run.stop.abort();
}

function endingOf(
  end: BackgroundEnd,
  stoppedAs: StopReason | undefined,
): Pick<EndedRun, "state" | "error"> {
  // Its events go with it, however it ended.
  if (stoppedAs === "switched-off") return { state: "switched-off", error: null };
  switch (end.kind) {
    case "done":
      return { state: "done", error: null };
    case "failed":
      return {
        state: "failed",
        error: { ...end.error, message: storableText(end.error.message) },
      };
    case "stopped":
      return { state: "stopped-by-alarm", error: null };
  }
}

/** Waits for `work`, or no longer than until the signal aborts. */
async function unlessAborted(work: Promise<void>, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  let abort: (() => void) | undefined;
  const aborted = new Promise<void>((resolve) => {
    abort = resolve;
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    await Promise.race([work, aborted]);
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
  }
}
