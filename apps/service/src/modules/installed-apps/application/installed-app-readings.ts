import { randomUUID } from "node:crypto";
import { Injectable, Optional } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import type { GuardExchange } from "../domain/guard-answers.js";
import { InstalledAppRefused } from "../domain/installed-app-refused.js";
import { setupStateOf, withSetupCheck, type SetupCheck } from "../domain/installed-app.js";
import {
  didNotStart,
  exchangeFailure,
  keepLook,
  lookResultOf,
  setupCheckIn,
  setupFailure,
  type LookResult,
} from "../domain/look.js";
import { fingerprintOf, type LookOperation, type OperationCommand } from "../domain/operations.js";
import type { NewestReading, OperationEntry, RecordAuthor } from "../domain/record.js";
import { serverState, type HostKey, type Server, type UserMention } from "../domain/server.js";
import { InstalledAppProjects } from "../ports/installed-app-projects.js";
import { InstalledAppRepository } from "../ports/installed-app-repository.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { ServerConnections } from "../ports/server-connections.js";
import { InstalledApps, type AppOnServer } from "./installed-apps.js";
import { Servers, TEST_INSTANCE_CONNECTS_NOWHERE } from "./servers.js";

/** How old a reading may be before opening the app reads it again (spec §2.18, "When status is read"). */
const READING_AGE_MS = 5 * 60_000;
/** The guard's `check` runs nothing, so it answers at once or not at all. */
const CHECK_TIME_LIMIT_SECONDS = 20;

const THE_OFFICE: RecordAuthor = { kind: "office" };

/** An app on a Server whose host key the user confirmed, so it may be talked to. */
interface TrustedApp extends AppOnServer {
  readonly hostKey: HostKey;
}

type SetupChecked = { readonly check: SetupCheck } | { readonly failure: string };

/** Reads the Installed apps on their Servers: the setup check, Status and Logs (spec §2.18). */
@Injectable()
export class InstalledAppReadings {
  /** The readings running now, by app, operation and command, so two readers share one. */
  private readonly running = new Map<string, Promise<OperationEntry>>();

  constructor(
    private readonly apps: InstalledApps,
    private readonly repository: InstalledAppRepository,
    private readonly servers: Servers,
    private readonly connections: ServerConnections,
    private readonly projects: InstalledAppProjects,
    private readonly alarm: OfficeFireAlarm,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  /** Runs Status or Logs for the user who asked; answers the newest, and why this one gave none. */
  async read(id: string, operation: LookOperation, user: UserMention): Promise<NewestReading> {
    const found = await this.apps.get(id);
    const command = found.app.commands[operation];
    if (command === undefined) throw new InstalledAppRefused(["No command yet."]);
    await this.shared(await this.trusted(found), operation, command, { kind: "user", ...user });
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
      await this.shared(await this.trusted(found), operation, command, THE_OFFICE);
    }
    return this.apps.newestReading(id, operation);
  }

  /** Check the setup: asks the Server what it has, running nothing of the app. */
  async checkSetup(id: string): Promise<AppOnServer> {
    const checked = await this.checked(await this.trusted(await this.apps.get(id)));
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

  /** Refuses what may not connect at all: the fire alarm on, or a host key that waits. */
  private async trusted({ app, server }: AppOnServer): Promise<TrustedApp> {
    if (await this.alarm.isOn()) throw new InstalledAppRefused(["The fire alarm is on."]);
    if (server.confirmedHostKey === null) {
      throw new InstalledAppRefused([
        `Confirm the host key of ${server.name} first, under Settings › Servers.`,
      ]);
    }
    if (server.hostKeyToConfirm !== null) {
      throw new InstalledAppRefused([
        `${server.name} answers with another host key than the confirmed one. Look at it under Settings › Servers.`,
      ]);
    }
    return { app, server, hostKey: server.confirmedHostKey };
  }

  private shared(
    trusted: TrustedApp,
    operation: LookOperation,
    command: OperationCommand,
    by: RecordAuthor,
  ): Promise<OperationEntry> {
    const key = `${trusted.app.id} ${operation} ${fingerprintOf(command)}`;
    const running = this.running.get(key);
    if (running !== undefined) return running;
    const reading = this.look(trusted, operation, command, by).finally(() =>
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
  ): Promise<OperationEntry> {
    const { app } = trusted;
    const id = randomUUID();
    const startedAt = this.schedule.now();
    const result = await this.resultOf(trusted, operation, command);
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
  ): Promise<LookResult> {
    const checked = await this.checked(trusted);
    if ("failure" in checked) return didNotStart(checked.failure);
    const failure = setupFailure(trusted.app, operation, checked.check);
    if (failure !== undefined) return didNotStart(failure);
    const request = `${operation} ${fingerprintOf(command)}`;
    const exchange = await this.ask(trusted, request, command.timeLimitSeconds);
    return lookResultOf(exchange, command, trusted.server.name);
  }

  /** Asks the guard what the Server has, and keeps the answer with the app. */
  private async checked(trusted: TrustedApp): Promise<SetupChecked> {
    const { app, server } = trusted;
    const exchange = await this.ask(trusted, "check", CHECK_TIME_LIMIT_SECONDS);
    const check = setupCheckIn(exchange, this.schedule.now());
    if (check === undefined) {
      // Only an exchange without an answer leaves no check.
      return {
        failure:
          exchange.kind === "answered"
            ? "The Server gave no answer."
            : exchangeFailure(exchange, server.name),
      };
    }
    await this.apps.changed(app.id, (held) => ({
      app: withSetupCheck(held, check, app.key.publicKey),
      entries: [],
    }));
    return { check };
  }

  private async ask(
    { app, server, hostKey }: TrustedApp,
    request: string,
    timeLimitSeconds: number,
  ): Promise<GuardExchange> {
    if (this.testInstance.on) {
      return { kind: "unreachable", reason: TEST_INSTANCE_CONNECTS_NOWHERE };
    }
    const { id: installedAppId, account } = app;
    const { address, port } = server;
    const target = { installedAppId, account, address, port, hostKey };
    const exchange = await this.connections.ask(target, request, timeLimitSeconds);
    await this.tellServer(server, exchange);
    return exchange;
  }

  /** What an exchange shows of the Server itself is found by its own connection test. */
  private async tellServer(server: Server, { kind }: GuardExchange): Promise<void> {
    const failed = kind === "unreachable" || kind === "host-key-changed";
    if (failed || serverState(server) === "unreachable") await this.servers.test(server.id);
  }
}
