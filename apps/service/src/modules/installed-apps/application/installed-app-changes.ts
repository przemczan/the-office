import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from "@nestjs/common";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import type { RunAsked } from "../domain/agent-calls.js";
import type { Answered } from "../domain/guard-answers.js";
import { InstalledAppNotFound, InstalledAppRefused } from "../domain/installed-app-refused.js";
import type { InstalledApp, InstalledAppChange } from "../domain/installed-app.js";
import { setupFailure } from "../domain/look.js";
import { fingerprintOf, type ChangeOperation } from "../domain/operations.js";
import type { OperationEntry } from "../domain/record.js";
import { didNotStart, type RunResult } from "../domain/run-result.js";
import {
  askingServer,
  endChange,
  followedUntil,
  lostForGood,
  outcomeOfFollowing,
  outcomeOfStart,
  startChange,
  withConnectionLost,
  withOutputSoFar,
  type ChangeAsked,
  type ChangeOutcome,
  type RunningChange,
} from "../domain/running-change.js";
import { InstalledAppProjects } from "../ports/installed-app-projects.js";
import { InstalledAppRepository } from "../ports/installed-app-repository.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { InstalledAppReadings } from "./installed-app-readings.js";
import { InstalledApps, type AppOnServer } from "./installed-apps.js";
import { LatestAtMost } from "./latest-at-most.js";
import { ServerQuestions, type TrustedApp } from "./server-questions.js";

/** How long The Office waits before it tries a lost connection again. */
const RETRY_MS = 10_000;
/** How often at most what a change printed so far is saved. */
const SAVE_EVERY_MS = 1000;
/** Following a change past its time limit still gets this long to learn how it ended. */
const LAST_TRY_SECONDS = 20;

/** An app whose change runs now, as last read. */
interface FollowedApp extends AppOnServer {
  readonly change: RunningChange;
}

/** What is asked of a change, besides who asks. */
type AskedOfChange = Pick<ChangeAsked, "operation" | "skipBackup" | "backUpFirst">;

/** An Agent's call that waits for the end of its change. */
interface ChangeWait {
  /** The update's, when a backup runs first. */
  readonly runId: string;
  readonly over: () => void;
}

/**
 * Runs the operations that change an Installed app (spec §2.18, "Changing an app"). The app keeps
 * the change running now, so The Office goes on following it after a lost connection or a restart.
 */
@Injectable()
export class InstalledAppChanges implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(InstalledAppChanges.name);
  private readonly shutdown = new AbortController();
  /** What the shutdown waits for, while the database still answers. */
  private readonly following = new Set<Promise<unknown>>();
  private readonly retries = new Map<string, Wait>();
  /** The waits, by app. */
  private readonly waits = new Map<string, readonly ChangeWait[]>();

  constructor(
    private readonly apps: InstalledApps,
    private readonly repository: InstalledAppRepository,
    private readonly readings: InstalledAppReadings,
    private readonly questions: ServerQuestions,
    private readonly projects: InstalledAppProjects,
    private readonly alarm: OfficeFireAlarm,
    private readonly schedule: Schedule,
  ) {}

  /** Goes on with what ran as The Office stopped. */
  async onApplicationBootstrap(): Promise<void> {
    for (const { id, runningChange } of await this.repository.list()) {
      if (runningChange === null) continue;
      if (runningChange.askedAt === null) {
        const result = didNotStart("The Office restarted before it started.");
        this.inBackground(id, async () => {
          await this.end(id, runningChange, result);
        });
        continue;
      }
      await this.keep(id, runningChange.runId, (app, change) =>
        withConnectionLost(app, change, this.schedule.now()),
      );
      this.inBackground(id, () => this.goOn(id));
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.shutdown.abort();
    for (const retry of this.retries.values()) retry.cancel();
    this.retries.clear();
    for (const id of this.waits.keys()) this.endWaits(id);
    await Promise.all(this.following);
  }

  /** Starts Restart, Back up or Update; it then runs on by itself. */
  async start(id: string, asked: AskedOfChange, askedBy: RunAsked): Promise<AppOnServer> {
    const started = await this.started(id, asked, askedBy);
    this.inBackground(id, () => this.goOn(id));
    return started;
  }

  /**
   * Starts a change and waits for its end, and for the Status read after it: an update's entry when
   * a backup ran first. Its entry has no ending when The Office stopped meanwhile.
   */
  async runToItsEnd(
    id: string,
    asked: AskedOfChange,
    askedBy: RunAsked,
  ): Promise<OperationEntry | undefined> {
    const change = (await this.started(id, asked, askedBy)).app.runningChange;
    if (change === null) throw new Error(`The change of the Installed app ${id} didn't start.`);
    const runId = change.updateAfter?.runId ?? change.runId;
    const isOver = new Promise<void>((over) => {
      this.waits.set(id, [...(this.waits.get(id) ?? []), { runId, over }]);
    });
    const read = isOver.then(() => this.apps.run(id, runId));
    const settled: Promise<unknown> = read
      .catch(() => undefined)
      .finally(() => this.following.delete(settled));
    this.following.add(settled);
    if (this.isStopping) this.endWaits(id);
    else this.inBackground(id, () => this.goOn(id));
    return read;
  }

  private async started(id: string, asked: AskedOfChange, askedBy: RunAsked): Promise<AppOnServer> {
    await this.questions.trusted(await this.apps.get(id));
    const at = this.schedule.now();
    return this.apps.changed(id, (app) =>
      startChange(app, { ...asked, ...askedBy, at, newId: randomUUID }),
    );
  }

  /** Ends the waits for the change, or every wait on the app when none is named. */
  private endWaits(id: string, change?: RunningChange): void {
    const waits = this.waits.get(id) ?? [];
    const isOver = ({ runId }: ChangeWait): boolean =>
      change === undefined || runId === change.runId || runId === change.updateAfter?.runId;
    const left = waits.filter((wait) => !isOver(wait));
    if (left.length === 0) this.waits.delete(id);
    else this.waits.set(id, left);
    for (const wait of waits.filter(isOver)) wait.over();
  }

  private inBackground(id: string, follow: () => Promise<void>): void {
    this.following.add(this.tracked(id, follow));
  }

  /** Follows a change; the shutdown waits for it, and a failure is tried again later. */
  private tracked(id: string, follow: () => Promise<void>): Promise<void> {
    const followed = follow()
      .catch((error: unknown) => {
        // Removed meanwhile, which ended the run in its record.
        if (error instanceof InstalledAppNotFound) return this.endWaits(id);
        this.logger.error(`Following the change of the Installed app ${id} failed.`, error);
        this.tryAgainLater(id);
      })
      .finally(() => this.following.delete(followed));
    this.following.add(followed);
    return followed;
  }

  /** Takes the change running now, and the update after a backup, to its end or a lost connection. */
  private async goOn(id: string): Promise<void> {
    for (;;) {
      const { app, server } = await this.apps.get(id);
      const change = app.runningChange;
      if (change === null) return this.endWaits(id);
      if (this.isStopping) return;
      const followed = { app, server, change };
      const outcome =
        change.askedAt === null
          ? await this.startOnServer(followed)
          : await this.followOnServer(followed);
      // Ended by the shutdown, not by the Server: the next start goes on with it.
      if (this.isStopping && outcome.kind === "lost") return;
      if (outcome.kind === "ended") {
        if (!(await this.end(id, change, outcome.result))) return this.endWaits(id, change);
      } else if (this.schedule.now() >= followedUntil(await this.asKept(id, change))) {
        if (!(await this.end(id, change, lostForGood()))) return this.endWaits(id, change);
      } else {
        await this.keep(id, change.runId, (held, now) =>
          withConnectionLost(held, now, this.schedule.now()),
        );
        return this.tryAgainLater(id);
      }
    }
  }

  private tryAgainLater(id: string): void {
    if (this.isStopping) return;
    this.retries.get(id)?.cancel();
    const at = new Date(this.schedule.now().getTime() + RETRY_MS);
    const retry = this.schedule.once("installed-app-change", at, () => {
      this.retries.delete(id);
      return this.tracked(id, () => this.goOn(id));
    });
    this.retries.set(id, retry);
  }

  private async startOnServer({ app, change, ...found }: FollowedApp): Promise<ChangeOutcome> {
    const trusted = await this.trustedOrWhyNot({ app, ...found });
    if (typeof trusted === "string") return { kind: "ended", result: didNotStart(trusted) };
    const { signal } = this.shutdown;
    const versionBefore =
      change.operation === "update" ? await this.readings.versionNow(app.id, signal) : null;
    const checked = await this.questions.checkSetup(trusted, signal);
    if (this.isStopping) return { kind: "lost" };
    const failure =
      "failure" in checked
        ? checked.failure
        : setupFailure(withCommandOf(app, change), change.operation, checked.check);
    if (failure !== undefined) return { kind: "ended", result: didNotStart(failure) };

    const askedAt = this.schedule.now();
    await this.keep(app.id, change.runId, (held, now) =>
      askingServer(held, now, versionBefore, askedAt),
    );
    const { operation, command, runId } = change;
    const exchange = await this.savingOutput(trusted, runId, (onOutput) =>
      this.questions.ask(
        trusted,
        `${operation} ${fingerprintOf(command)} ${runId}`,
        command.timeLimitSeconds,
        { question: "change", signal, onOutput },
      ),
    );
    return outcomeOfStart(exchange, change, trusted.server.name);
  }

  private async followOnServer({ change, ...found }: FollowedApp): Promise<ChangeOutcome> {
    const trusted = this.withHostKeyOrNone(found);
    // Never talked to while its host key waits; the user may confirm it in time.
    if (trusted === undefined) return { kind: "lost" };
    const { operation, runId } = change;
    const leftMs = followedUntil(change).getTime() - this.schedule.now().getTime();
    const exchange = await this.savingOutput(trusted, runId, (onOutput) =>
      this.questions.askAgain(
        trusted,
        `follow ${operation} ${runId}`,
        Math.max(Math.ceil(leftMs / 1000), LAST_TRY_SECONDS),
        { question: "change", signal: this.shutdown.signal, onOutput },
      ),
    );
    return outcomeOfFollowing(exchange, await this.asKept(found.app.id, change));
  }

  /** Saves what comes while `ask` waits, masked as the record keeps it. */
  private async savingOutput<Result>(
    { app }: TrustedApp,
    runId: string,
    ask: (onOutput: (soFar: () => Answered) => void) => Promise<Result>,
  ): Promise<Result> {
    const hideProjectSecrets = await this.projects.maskSoFarOf(app.projectId);
    const saving = new LatestAtMost<() => Answered>(
      SAVE_EVERY_MS,
      (soFar) =>
        this.keep(app.id, runId, (held, change) =>
          withOutputSoFar(held, change, soFar(), hideProjectSecrets),
        ),
      (error) => this.logger.warn(`The output of the run ${runId} was not saved: ${String(error)}`),
    );
    try {
      return await ask((soFar) => saving.take(soFar));
    } finally {
      await saving.end();
    }
  }

  /** Ends the change and answers whether the update after it runs now. */
  private async end(
    id: string,
    { runId, operation }: RunningChange,
    result: RunResult,
  ): Promise<boolean> {
    const { app } = await this.apps.get(id);
    const hideProjectSecrets = await this.projects.maskOf(app.projectId);
    const updateRefusal = (await this.alarm.isOn()) ? "The fire alarm is on." : undefined;
    const endedAt = this.schedule.now();
    let hasEnded = false;
    const { app: after } = await this.apps.changed(id, (held) => {
      const change = held.runningChange;
      if (change?.runId !== runId) return { app: held, entries: [] };
      hasEnded = true;
      return endChange(held, change, result, endedAt, hideProjectSecrets, updateRefusal);
    });
    // Another change may start from here on, and is followed by itself.
    const updateRuns = after.runningChange !== null && after.runningChange.backupRunId === runId;
    if (hasEnded && !updateRuns && result.ending !== "did-not-start") {
      await this.readStatusAfter(id, runId, operation);
    }
    return updateRuns;
  }

  /**
   * However it ended: an update can fail with the new version running, or end well with the old.
   * The change is over by then, so a failure here is never a reason to follow it again.
   */
  private async readStatusAfter(
    id: string,
    runId: string,
    operation: ChangeOperation,
  ): Promise<void> {
    try {
      const version = await this.readings.versionNow(id, this.shutdown.signal);
      if (version === null || operation !== "update") return;
      await this.repository.setVersionAfter(id, runId, version);
      await this.apps.tellChanged(id);
    } catch (error) {
      if (error instanceof InstalledAppNotFound) return;
      this.logger.warn(`The status after the run ${runId} was not read: ${String(error)}`);
    }
  }

  /** Changes the app while that run is still the one running; tells who watches when it shows. */
  private async keep(
    id: string,
    runId: string,
    change: (app: InstalledApp, running: RunningChange) => InstalledAppChange,
  ): Promise<void> {
    let shows = false;
    await this.repository.update(id, (held) => {
      const before = held.runningChange;
      if (before?.runId !== runId) return { app: held, entries: [] };
      const changed = change(held, before);
      const { connectionLost } = changed.app.runningChange ?? before;
      shows = connectionLost?.triedAt.getTime() !== before.connectionLost?.triedAt.getTime();
      return changed;
    });
    if (shows) await this.apps.tellChanged(id);
  }

  /** The run as it is kept now: what came meanwhile may have changed it. */
  private async asKept(id: string, change: RunningChange): Promise<RunningChange> {
    const kept = (await this.repository.get(id))?.runningChange;
    return kept?.runId === change.runId ? kept : change;
  }

  private async trustedOrWhyNot(found: AppOnServer): Promise<TrustedApp | string> {
    try {
      return await this.questions.trusted(found);
    } catch (error) {
      if (error instanceof InstalledAppRefused) return error.message;
      throw error;
    }
  }

  private withHostKeyOrNone(found: AppOnServer): TrustedApp | undefined {
    try {
      return this.questions.withHostKey(found);
    } catch (error) {
      if (error instanceof InstalledAppRefused) return undefined;
      throw error;
    }
  }

  private get isStopping(): boolean {
    return this.shutdown.signal.aborted;
  }
}

/** The app with the command the user asked to run, which may have changed since. */
function withCommandOf(app: InstalledApp, { operation, command }: RunningChange): InstalledApp {
  return { ...app, commands: { ...app.commands, [operation]: command } };
}
