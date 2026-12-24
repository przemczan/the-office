import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { InstalledAppRefused } from "../domain/installed-app-refused.js";
import { setupStateOf } from "../domain/installed-app.js";
import { keepLook, lookResultOf, setupFailure } from "../domain/look.js";
import { fingerprintOf, type LookOperation, type OperationCommand } from "../domain/operations.js";
import type { NewestReading, OperationEntry, RecordAuthor } from "../domain/record.js";
import { didNotStart, type RunResult } from "../domain/run-result.js";
import type { UserMention } from "../domain/server.js";
import { InstalledAppProjects } from "../ports/installed-app-projects.js";
import { InstalledAppRepository } from "../ports/installed-app-repository.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { InstalledApps, type AppOnServer } from "./installed-apps.js";
import { ServerQuestions, type TrustedApp } from "./server-questions.js";

/** How old a reading may be before opening the app reads it again (spec §2.18, "When status is read"). */
const READING_AGE_MS = 5 * 60_000;

const THE_OFFICE: RecordAuthor = { kind: "office" };

/** Reads the Installed apps on their Servers: the setup check, Status and Logs (spec §2.18). */
@Injectable()
export class InstalledAppReadings {
  /** The readings running now, by app, operation and command, so two readers share one. */
  private readonly running = new Map<string, Promise<OperationEntry>>();

  constructor(
    private readonly apps: InstalledApps,
    private readonly repository: InstalledAppRepository,
    private readonly questions: ServerQuestions,
    private readonly projects: InstalledAppProjects,
    private readonly alarm: OfficeFireAlarm,
    private readonly schedule: Schedule,
  ) {}

  /** Runs Status or Logs for the user who asked; answers the newest, and why this one gave none. */
  async read(id: string, operation: LookOperation, user: UserMention): Promise<NewestReading> {
    const found = await this.apps.get(id);
    const command = found.app.commands[operation];
    if (command === undefined) throw new InstalledAppRefused(["No command yet."]);
    await this.shared(await this.questions.trusted(found), operation, command, {
      kind: "user",
      ...user,
    });
    return this.apps.newestReading(id, operation);
  }

  /**
   * The Office's own reading as the app is opened: only when the last one is too old and there is
   * something to read. Answers the newest, and why a later one gave none.
   */
  async readIfOld(id: string, operation: LookOperation): Promise<NewestReading> {
    const found = await this.apps.get(id);
    const command = found.app.commands[operation];
    if (command !== undefined && (await this.isDue(found, operation))) {
      await this.shared(await this.questions.trusted(found), operation, command, THE_OFFICE);
    }
    return this.apps.newestReading(id, operation);
  }

  /** Reads Status for The Office around a change; the version it gave, null when it gave none. */
  async versionNow(id: string, signal: AbortSignal): Promise<string | null> {
    const found = await this.apps.get(id);
    const command = found.app.commands.status;
    if (command === undefined || (await this.alarm.isOn())) return null;
    const { confirmedHostKey, hostKeyToConfirm } = found.server;
    if (confirmedHostKey === null || hostKeyToConfirm !== null) return null;
    const trusted = await this.questions.trusted(found);
    // One already running may have begun before the change, so it says nothing of now.
    await this.running.get(runningKey(found.app.id, "status", command));
    await this.shared(trusted, "status", command, THE_OFFICE, signal);
    const { status, statusFailure } = (await this.apps.get(id)).app;
    return statusFailure === null ? (status?.version ?? null) : null;
  }

  /** Check the setup: asks the Server what it has, running nothing of the app. */
  async checkSetup(id: string): Promise<AppOnServer> {
    const checked = await this.questions.checkSetup(
      await this.questions.trusted(await this.apps.get(id)),
    );
    if ("failure" in checked) throw new InstalledAppRefused([checked.failure]);
    return this.apps.get(id);
  }

  private async isDue({ app, server }: AppOnServer, operation: LookOperation): Promise<boolean> {
    if (setupStateOf(app, server).state === "not-set-up") return false;
    if (server.confirmedHostKey === null || server.hostKeyToConfirm !== null) return false;
    if (await this.alarm.isOn()) return false;
    const asked = await this.repository.newestAsked(app.id, operation);
    const oldest = this.schedule.now().getTime() - READING_AGE_MS;
    return asked === undefined || asked.at.getTime() < oldest;
  }

  private shared(
    trusted: TrustedApp,
    operation: LookOperation,
    command: OperationCommand,
    by: RecordAuthor,
    signal?: AbortSignal,
  ): Promise<OperationEntry> {
    const key = runningKey(trusted.app.id, operation, command);
    const running = this.running.get(key);
    if (running !== undefined) return running;
    const reading = this.look(trusted, operation, command, by, signal).finally(() =>
      this.running.delete(key),
    );
    this.running.set(key, reading);
    return reading;
  }

  private async look(
    trusted: TrustedApp,
    operation: LookOperation,
    command: OperationCommand,
    by: RecordAuthor,
    signal?: AbortSignal,
  ): Promise<OperationEntry> {
    const { app } = trusted;
    const id = randomUUID();
    const startedAt = this.schedule.now();
    const result = await this.resultOf(trusted, operation, command, signal);
    const endedAt = this.schedule.now();
    const hideProjectSecrets = await this.projects.maskOf(app.projectId);
    let entry: OperationEntry | undefined;
    await this.apps.changed(app.id, (held) => {
      const look = { id, operation, command, by, startedAt, endedAt, result };
      const kept = keepLook(held, look, hideProjectSecrets);
      entry = kept.entry;
      return kept;
    });
    if (entry === undefined) throw new Error(`The run ${id} left no entry in the record.`);
    return entry;
  }

  private async resultOf(
    trusted: TrustedApp,
    operation: LookOperation,
    command: OperationCommand,
    signal: AbortSignal | undefined,
  ): Promise<RunResult> {
    const checked = await this.questions.checkSetup(trusted, signal);
    if ("failure" in checked) return didNotStart(checked.failure);
    const failure = setupFailure(trusted.app, operation, checked.check);
    if (failure !== undefined) return didNotStart(failure);
    const request = `${operation} ${fingerprintOf(command)}`;
    const exchange = await this.questions.ask(trusted, request, command.timeLimitSeconds, {
      signal,
    });
    return lookResultOf(exchange, command, trusted.server.name);
  }
}

function runningKey(id: string, operation: LookOperation, command: OperationCommand): string {
  return `${id} ${operation} ${fingerprintOf(command)}`;
}
