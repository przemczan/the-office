import { randomUUID } from "node:crypto";
import {
  Injectable,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { RunAsked } from "../domain/agent-calls.js";
import {
  commandCheckFailure,
  commandResultOf,
  endCommand,
  MAY_STILL_RUN,
  startCommand,
  type CommandAsked,
} from "../domain/any-command.js";
import { InstalledAppChanged } from "../domain/installed-app-events.js";
import { InstalledAppNotFound } from "../domain/installed-app-refused.js";
import type { InstalledApp } from "../domain/installed-app.js";
import type { OperationEntry } from "../domain/record.js";
import { didNotStart, type RunResult } from "../domain/run-result.js";
import { InstalledAppProjects } from "../ports/installed-app-projects.js";
import { InstalledAppRepository } from "../ports/installed-app-repository.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { InstalledApps } from "./installed-apps.js";
import { ServerQuestions, type TrustedApp } from "./server-questions.js";

/** A command from its asking to its end, with the app as last read. */
interface RunningCommand {
  app: InstalledApp;
  /** Ends the connection; the reason is the words the record gives. */
  readonly stop: AbortController;
}

/**
 * Runs any command on an Installed app's Server for an Agent, while Full access is on in both
 * places (spec §2.18, "Full access"). The command runs inside its connection, so it ends with
 * whatever ends that: the session's stop, the fire alarm's ASAP, Full access turned off, the app
 * removed, or The Office stopping.
 */
@Injectable()
export class AnyCommands
  implements OnModuleInit, OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly running = new Set<RunningCommand>();
  /** What the shutdown waits for, while the database still answers. */
  private readonly ending = new Set<Promise<unknown>>();
  private isStopping = false;

  constructor(
    private readonly apps: InstalledApps,
    private readonly repository: InstalledAppRepository,
    private readonly questions: ServerQuestions,
    private readonly projects: InstalledAppProjects,
    private readonly alarm: OfficeFireAlarm,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.alarm.onSoundedAsap(() => this.stopAll("The fire alarm stopped it."));
    this.events.subscribe(InstalledAppChanged, ({ installedAppId }) =>
      this.stopWithoutFullAccess(installedAppId),
    );
  }

  /** Whatever still runs in the record lost its connection as The Office stopped. */
  async onApplicationBootstrap(): Promise<void> {
    const reason = `The Office stopped before it ended. ${MAY_STILL_RUN}`;
    await this.repository.endCommandsLeft(this.schedule.now(), reason);
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.isStopping = true;
    this.stopAll("The Office stopped before it ended.");
    await Promise.all(this.ending);
  }

  /** Runs it to its end and answers its entry; `sessionStop` is the calling session's end. */
  run(
    id: string,
    asked: CommandAsked,
    askedBy: RunAsked,
    sessionStop: AbortSignal,
  ): Promise<OperationEntry> {
    const run = this.runToItsEnd(id, asked, askedBy, sessionStop);
    const settled: Promise<unknown> = run
      .catch(() => undefined)
      .finally(() => this.ending.delete(settled));
    this.ending.add(settled);
    return run;
  }

  private async runToItsEnd(
    id: string,
    asked: CommandAsked,
    askedBy: RunAsked,
    sessionStop: AbortSignal,
  ): Promise<OperationEntry> {
    const found = await this.apps.get(id);
    const running: RunningCommand = { app: found.app, stop: new AbortController() };
    const stopWithSession = (): void => running.stop.abort("The Agent was stopped.");
    sessionStop.addEventListener("abort", stopWithSession);
    if (sessionStop.aborted) stopWithSession();
    // Before the alarm is asked, so one sounded from here on is heard.
    this.running.add(running);
    if (this.isStopping) running.stop.abort("The Office is stopping.");
    try {
      const trusted = await this.questions.trusted(found);
      const entry = await this.started(running, asked, askedBy);
      const result = await this.resultOf({ ...trusted, app: running.app }, asked, running).catch(
        async (error: unknown) => {
          await this.ended(running, entry, FAILED_HERE);
          throw error;
        },
      );
      return await this.ended(running, entry, result);
    } finally {
      this.running.delete(running);
      sessionStop.removeEventListener("abort", stopWithSession);
    }
  }

  /** Refused, or in the record from here on. */
  private async started(
    running: RunningCommand,
    asked: CommandAsked,
    askedBy: RunAsked,
  ): Promise<OperationEntry> {
    const started = { id: randomUUID(), at: this.schedule.now() };
    let entry: OperationEntry | undefined;
    await this.apps.changed(running.app.id, (held) => {
      entry = startCommand(held, asked, askedBy, started);
      running.app = held;
      return { app: held, entries: [entry] };
    });
    if (entry === undefined) throw new Error(`The command ${started.id} left no entry.`);
    return entry;
  }

  private async resultOf(
    trusted: TrustedApp,
    { command, timeLimitSeconds }: CommandAsked,
    { stop: { signal } }: RunningCommand,
  ): Promise<RunResult> {
    if (signal.aborted) return didNotStart(stopWords(signal) ?? "");
    const checked = await this.questions.checkFullAccess(trusted, undefined, signal);
    const failure =
      stopWords(signal) ??
      ("failure" in checked ? checked.failure : commandCheckFailure(checked.check));
    if (failure !== undefined) return didNotStart(failure);
    const exchange = await this.questions.ask(trusted, "run", timeLimitSeconds, {
      question: "any-command",
      keyOf: "full-access",
      inputLine: command,
      signal,
    });
    return commandResultOf(exchange, timeLimitSeconds, trusted.server.name, stopWords(signal));
  }

  /** Ends its entry, also when the app was removed meanwhile: the record outlives it. */
  private async ended(
    running: RunningCommand,
    entry: OperationEntry,
    result: RunResult,
  ): Promise<OperationEntry> {
    const { id, projectId } = running.app;
    const hideProjectSecrets = await this.projects.maskOf(projectId);
    const endedAt = this.schedule.now();
    let over = entry;
    const endWith = (app: InstalledApp): OperationEntry =>
      (over = endCommand(app, entry, result, endedAt, hideProjectSecrets));
    try {
      await this.apps.changed(id, (held) => ({ app: held, entries: [endWith(held)] }));
    } catch (error) {
      if (!(error instanceof InstalledAppNotFound)) throw error;
      await this.repository.endRunOfRemoved(endWith(running.app));
      await this.events.publish(new InstalledAppChanged(id, projectId));
    }
    return over;
  }

  private stopAll(reason: string): void {
    for (const { stop } of this.running) stop.abort(reason);
  }

  /** The app changed: its commands stop once it is gone, or no longer has the same Full access. */
  private async stopWithoutFullAccess(id: string): Promise<void> {
    const commands = [...this.running].filter(({ app }) => app.id === id);
    if (commands.length === 0) return;
    const app = await this.repository.get(id);
    for (const command of commands) {
      if (app === undefined) command.stop.abort("The Installed app was removed.");
      else if (keyIn(app) !== keyIn(command.app)) command.stop.abort("Full access was turned off.");
      // Kept as last read, so its Texts to hide still mask the output once it is removed.
      else command.app = app;
    }
  }
}

const FAILED_HERE: RunResult = {
  ending: "not-known",
  reason: `The Office failed while it ran. ${MAY_STILL_RUN}`,
  exitCode: null,
  output: null,
  cutBytes: 0,
};

function keyIn({ fullAccess }: InstalledApp): string | undefined {
  return fullAccess?.key.publicKey.key;
}

/** Why the connection was ended from here; undefined while nothing ended it. */
function stopWords(signal: AbortSignal): string | undefined {
  return signal.aborted ? String(signal.reason) : undefined;
}
