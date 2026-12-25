import { Injectable, Optional } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import type { GuardExchange } from "../domain/guard-answers.js";
import { fullAccessStateOf, withFullAccessCheck } from "../domain/full-access.js";
import { InstalledAppRefused } from "../domain/installed-app-refused.js";
import {
  fullAccessChecked,
  withSetupCheck,
  type InstalledApp,
  type InstalledAppChange,
  type SetupCheck,
} from "../domain/installed-app.js";
import { exchangeFailure, setupCheckIn } from "../domain/look.js";
import { serverState, type HostKey, type UserMention } from "../domain/server.js";
import { fullAccessAccountFor } from "../domain/server-setup.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { ServerConnections, type AskOptions } from "../ports/server-connections.js";
import type { KeyOf } from "../ports/server-keys.js";
import { InstalledApps, type AppOnServer } from "./installed-apps.js";
import { Servers, TEST_INSTANCE_CONNECTS_NOWHERE } from "./servers.js";

/** The guard's `check` runs nothing, so it answers at once or not at all. */
const CHECK_TIME_LIMIT_SECONDS = 20;

/** An app on a Server whose host key the user confirmed, so it may be talked to. */
export interface TrustedApp extends AppOnServer {
  readonly hostKey: HostKey;
}

/** How to ask, and by which of the app's accounts; the operations' unless told. */
export interface QuestionOptions extends AskOptions {
  readonly keyOf?: KeyOf;
}

export type SetupChecked = { readonly check: SetupCheck } | { readonly failure: string };

/** Asks an Installed app's guard on its Server, once the Server may be talked to at all. */
@Injectable()
export class ServerQuestions {
  constructor(
    private readonly apps: InstalledApps,
    private readonly servers: Servers,
    private readonly connections: ServerConnections,
    private readonly alarm: OfficeFireAlarm,
    private readonly schedule: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  /** Refuses what may start nothing new: the fire alarm on, or a host key that waits. */
  async trusted(found: AppOnServer): Promise<TrustedApp> {
    if (await this.alarm.isOn()) throw new InstalledAppRefused(["The fire alarm is on."]);
    return this.withHostKey(found);
  }

  /** Refuses a Server whose host key waits; the fire alarm doesn't stop following what runs. */
  withHostKey({ app, server }: AppOnServer): TrustedApp {
    if (server.confirmedHostKey === null) {
      throw new InstalledAppRefused([
        `Confirm the host key of ${server.name} first, on its page under Servers.`,
      ]);
    }
    if (server.hostKeyToConfirm !== null) {
      throw new InstalledAppRefused([
        `${server.name} answers with another host key than the confirmed one. Look at it on its page under Servers.`,
      ]);
    }
    return { app, server, hostKey: server.confirmedHostKey };
  }

  /** Asks the guard what the Server has, and keeps the answer with the app. */
  async checkSetup(trusted: TrustedApp, signal?: AbortSignal): Promise<SetupChecked> {
    const { app } = trusted;
    return this.checked(trusted, "operations", signal, (held, check) => ({
      app: withSetupCheck(held, check, app.key.publicKey),
      entries: [],
    }));
  }

  /**
   * Asks the second account whether Full access is on on the Server, and keeps the answer with the
   * app; for the user who asked, a change of it is an entry of the record.
   */
  async checkFullAccess(
    trusted: TrustedApp,
    user?: UserMention,
    signal?: AbortSignal,
  ): Promise<SetupChecked> {
    const { app } = trusted;
    const askedWith = app.fullAccess?.key.publicKey;
    if (askedWith === undefined) throw new InstalledAppRefused(["Full access is off."]);
    let isOtherwise = false;
    const checked = await this.checked(trusted, "full-access", signal, (held, check) => {
      const after = withFullAccessCheck(held, check, askedWith);
      isOtherwise = fullAccessStateOf(after) !== fullAccessStateOf(held);
      return user === undefined
        ? { app: after, entries: [] }
        : fullAccessChecked(held, after, this.apps.madeBy(user));
    });
    if (isOtherwise) await this.apps.tellReachedBy(app);
    return checked;
  }

  private async checked(
    trusted: TrustedApp,
    keyOf: KeyOf,
    signal: AbortSignal | undefined,
    keep: (held: InstalledApp, check: SetupCheck) => InstalledAppChange,
  ): Promise<SetupChecked> {
    const { app, server } = trusted;
    const options = { question: "check", signal, keyOf } as const;
    const exchange = await this.ask(trusted, "check", CHECK_TIME_LIMIT_SECONDS, options);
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
    await this.apps.changed(app.id, (held) => keep(held, check));
    return { check };
  }

  async ask(
    trusted: TrustedApp,
    request: string,
    timeLimitSeconds: number,
    options: QuestionOptions,
  ): Promise<GuardExchange> {
    const exchange = await this.askOnly(trusted, request, timeLimitSeconds, options);
    const isUnreachable = serverState(trusted.server) === "unreachable";
    if (tellsOfServer(exchange) || isUnreachable) await this.servers.test(trusted.server.id);
    return exchange;
  }

  /** Asks once more after a lost connection: the Server is tested only when its state changed. */
  async askAgain(
    trusted: TrustedApp,
    request: string,
    timeLimitSeconds: number,
    options: QuestionOptions,
  ): Promise<GuardExchange> {
    const exchange = await this.askOnly(trusted, request, timeLimitSeconds, options);
    const isUnreachable = serverState(trusted.server) === "unreachable";
    if (tellsOfServer(exchange) !== isUnreachable) await this.servers.test(trusted.server.id);
    return exchange;
  }

  private async askOnly(
    { app, server, hostKey }: TrustedApp,
    request: string,
    timeLimitSeconds: number,
    { keyOf = "operations", ...options }: QuestionOptions,
  ): Promise<GuardExchange> {
    if (this.testInstance.on) {
      return { kind: "unreachable", reason: TEST_INSTANCE_CONNECTS_NOWHERE };
    }
    const { id: installedAppId, projectId } = app;
    const account = keyOf === "full-access" ? fullAccessAccountFor(app.account) : app.account;
    const { address, port } = server;
    const target = { installedAppId, projectId, account, keyOf, address, port, hostKey };
    return this.connections.ask(target, request, timeLimitSeconds, options);
  }
}

/** A failure that is the Server's own, which its connection test finds the reason of. */
function tellsOfServer({ kind }: GuardExchange): boolean {
  return kind === "unreachable" || kind === "host-key-changed";
}
