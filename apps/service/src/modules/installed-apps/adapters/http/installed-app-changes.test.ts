import type { INestApplication } from "@nestjs/common";
import {
  installedAppSchema,
  recordPageSchema,
  runWithOutputSchema,
  serverSchema,
  type InstalledApp,
  type RunWithOutput,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { ManualSchedule } from "../../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../../platform/schedule/schedule.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { InstalledAppChanges } from "../../application/installed-app-changes.js";
import { askedByUser } from "../../domain/agent-calls.js";
import type { Answered, GuardExchange } from "../../domain/guard-answers.js";
import {
  fingerprintOf,
  type ChangeOperation,
  type Operation,
  type OperationCommand,
} from "../../domain/operations.js";
import { ED25519_KEY } from "../../domain/server.fixtures.js";
import type { ServerAnswer } from "../../domain/server.js";
import { SETUP_VERSION } from "../../domain/server-setup.js";
import { installedAppStandIns, SwitchedAlarm } from "../../installed-apps.fixtures.js";
import { InstalledAppsModule } from "../../installed-apps.module.js";
import {
  ServerConnections,
  type AskOptions,
  type GuardTarget,
} from "../../ports/server-connections.js";

const NOW = new Date("2026-12-24T10:00:00.000Z");
const MINUTE_MS = 60_000;
const RETRY_MS = 10_000;

function commandOf(line: string): OperationCommand {
  return { line, runAs: "root", timeLimitSeconds: 600 };
}

function answered(word: string, rest = ""): Answered {
  const firstLine = `the-office-guard ${SETUP_VERSION} ${word}`;
  return { kind: "answered", firstLine, rest, cutBytes: 0, timedOut: false };
}

/** A connection that starts or follows a change, open until the test ends it. */
class OpenConnection {
  readonly exchange: Promise<GuardExchange>;
  private settle: (exchange: GuardExchange) => void = () => undefined;
  private printed = "";

  constructor(
    readonly request: string,
    private readonly options: AskOptions,
  ) {
    this.exchange = new Promise((resolve) => {
      this.settle = resolve;
    });
    options.signal?.addEventListener("abort", () => this.drop());
    // As ssh does: one opened while The Office stops already ends at once.
    if (options.signal?.aborted) this.drop();
  }

  get runId(): string {
    return this.request.split(" ").at(-1) ?? "";
  }

  print(text: string): void {
    this.printed += text;
    this.options.onOutput?.(() => answered("started", this.printed));
  }

  end(exitCode: number): void {
    this.settle(answered("started", `${this.printed}\nthe-office-guard ended ${exitCode}\n`));
  }

  gone(): void {
    this.settle(answered("started", `${this.printed}\nthe-office-guard gone\n`));
  }

  refuse(why: string): void {
    this.settle(answered(`refused ${why}`));
  }

  drop(): void {
    this.settle(answered("started", this.printed));
  }

  fail(exchange: GuardExchange): void {
    this.settle(exchange);
  }
}

/** A Server set up with the commands given, whose Status prints `version`. */
class ServerInTest extends ServerConnections {
  readonly setUp = new Map<Operation, OperationCommand>();
  readonly connections: OpenConnection[] = [];
  version = "1.4.2";
  isUnreachable = false;

  hostKeys(): Promise<ServerAnswer> {
    return Promise.resolve({ kind: "answered", hostKeys: [ED25519_KEY] });
  }

  ask(
    _target: GuardTarget,
    request: string,
    _timeLimitSeconds: number,
    options: AskOptions = {},
  ): Promise<GuardExchange> {
    if (this.isUnreachable) {
      return Promise.resolve({ kind: "unreachable", reason: "Nothing answers on port 22." });
    }
    if (request === "check") {
      const lines = [...this.setUp].map(
        ([operation, command]) => `${operation} ${fingerprintOf(command)}\n`,
      );
      return Promise.resolve(answered("check", lines.join("")));
    }
    if (request.startsWith("status ")) {
      const rest = `Version: ${this.version}\n\nthe-office-guard ended 0\n`;
      return Promise.resolve(answered("started", rest));
    }
    const connection = new OpenConnection(request, options);
    this.connections.push(connection);
    return connection.exchange;
  }

  /** The nth connection of a change, once it is open. */
  connection(number: number): Promise<OpenConnection> {
    return vi.waitFor(() => {
      const connection = this.connections[number - 1];
      if (connection === undefined) throw new Error(`Connection ${number} isn't open yet.`);
      return connection;
    });
  }
}

let app: INestApplication;
let database: FreshTestDatabase;
let url: string;
let server: ServerInTest;
let alarm: SwitchedAlarm;
let schedule: ManualSchedule;
let id: string;

async function start(): Promise<void> {
  const started = await startTestApplication({
    database: { url: database.url },
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      InstalledAppsModule.register({ imports: [] }),
    ],
    overrides: [
      { provide: ServerConnections, useValue: server },
      { provide: Schedule, useValue: schedule },
      ...installedAppStandIns({ alarm }),
    ],
  });
  app = started.app;
  url = `${started.url}/api`;
}

/** Stops The Office with what it follows, and starts it again after `ms`. */
async function restartAfter(ms: number): Promise<void> {
  await app.close();
  schedule = new ManualSchedule();
  schedule.setTime(new Date(NOW.getTime() + ms));
  await start();
}

async function send(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return response.status === 204 ? undefined : response.json();
}

async function read(): Promise<InstalledApp> {
  return installedAppSchema.parse(await send("GET", `/installed-apps/${id}`));
}

async function setCommand(operation: Operation, line: string | null): Promise<void> {
  const command = line === null ? null : commandOf(line);
  await send("PUT", `/installed-apps/${id}/commands/${operation}`, { command });
  if (command === null) server.setUp.delete(operation);
  else server.setUp.set(operation, command);
}

/** Starts the change; answers the id of the run that began. */
async function change(operation: ChangeOperation, request: object = {}): Promise<string> {
  const started = await send("POST", `/installed-apps/${id}/changes/${operation}`, request);
  return installedAppSchema.parse(started).runningChange?.runId ?? "none";
}

async function run(runId: string): Promise<RunWithOutput> {
  const found = await send("GET", `/installed-apps/${id}/record/${runId}`);
  return runWithOutputSchema.parse(found);
}

function ended(runId: string): Promise<RunWithOutput> {
  return vi.waitFor(async () => {
    const found = await run(runId);
    if (found.ending === null) throw new Error("It still runs.");
    return found;
  });
}

async function changes(): Promise<unknown[]> {
  const page = await send("GET", `/installed-apps/${id}/record?show=changes`);
  return recordPageSchema.parse(page).rows;
}

/** Moves the clock on without waiting for what a retry follows. */
function passes(ms: number): void {
  void schedule.advanceBy(ms);
}

beforeEach(async () => {
  server = new ServerInTest();
  alarm = new SwitchedAlarm();
  schedule = new ManualSchedule();
  schedule.setTime(NOW);
  database = await freshTestDatabase();
  await start();
  const home = { name: "home-server", address: "home-server.lan" };
  const serverId = serverSchema.parse(await send("POST", "/servers", home)).id;
  await send("POST", `/servers/${serverId}/host-key-confirmation`, {
    fingerprint: ED25519_KEY.fingerprint,
  });
  const added = await send("POST", "/projects/the-office/installed-apps", {
    serverId,
    name: "office",
  });
  id = installedAppSchema.parse(added).id;
  await setCommand("status", "office status");
  await setCommand("restart", "systemctl restart office");
  await setCommand("back-up", "office back-up");
  await setCommand("update", "office update");
});

afterEach(async () => {
  await app.close();
  await database.drop();
});

describe("the changes of an Installed app", { timeout: 30_000 }, () => {
  it("shows what a restart prints as it comes, masked, and keeps how it ended", async () => {
    const runId = await change("restart");
    const connection = await server.connection(1);
    expect(connection.request).toBe(
      `restart ${fingerprintOf(commandOf("systemctl restart office"))} ${runId}`,
    );

    connection.print("Stopping\npassword=hunter22\nStart");
    await vi.waitFor(async () =>
      expect(await run(runId)).toMatchObject({
        ending: null,
        output: "Stopping\npassword=[hidden]\n",
      }),
    );
    expect((await read()).runningChange).toMatchObject({
      runId,
      operation: "restart",
      by: { kind: "user", name: "Ann Lee" },
      followedUntil: new Date(NOW.getTime() + 10 * MINUTE_MS).toISOString(),
      connectionLost: null,
    });
    connection.end(0);

    expect(await ended(runId)).toMatchObject({
      ending: "succeeded",
      exitCode: 0,
      output: "Stopping\npassword=[hidden]\nStart",
      commandLine: "systemctl restart office",
      runAs: "root",
    });
    expect((await read()).runningChange).toBeNull();
    // Read again by The Office after every change.
    await vi.waitFor(async () => expect((await read()).status?.version).toBe("1.4.2"));
  });

  it("never shows a part of a secret of several lines while the rest is still to come", async () => {
    const value = "first-half\nsecond-half";
    await send("POST", `/installed-apps/${id}/texts-to-hide`, { name: "certificate", value });
    const runId = await change("restart");
    const connection = await server.connection(1);

    connection.print("Reading it\nfirst-half\n");
    await vi.waitFor(async () => expect((await run(runId)).output).toBe("Reading it\n"));
    connection.print("second-half\nDone\n");
    connection.end(0);

    expect((await ended(runId)).output).toBe("Reading it\n[hidden]\nDone\n");
  });

  it("runs one change at a time, and refuses one with no command or in the alarm", async () => {
    const runId = await change("restart");

    await expect(change("back-up")).rejects.toThrow(
      /422 .*Restart is running, started by Ann Lee\./,
    );
    (await server.connection(1)).end(3);
    expect(await ended(runId)).toMatchObject({ ending: "failed", exitCode: 3 });

    await setCommand("restart", null);
    await expect(change("restart")).rejects.toThrow("No command yet.");
    alarm.on = true;
    await expect(change("back-up")).rejects.toThrow("The fire alarm is on.");
    expect(await changes()).toHaveLength(1);
  });

  it("backs up a Production app before its update, and keeps the version before and after", async () => {
    const backupId = await change("update");
    const { updateRunId } = (await read()).runningChange ?? {};
    (await server.connection(1)).end(0);

    const update = await server.connection(2);
    expect(update.request).toMatch(/^update /);
    expect(update.runId).toBe(updateRunId);
    server.version = "1.5.0";
    update.end(0);

    expect(await ended(backupId)).toMatchObject({
      operation: "back-up",
      ending: "succeeded",
      updateRunId,
    });
    await vi.waitFor(async () =>
      expect(await run(update.runId)).toMatchObject({
        operation: "update",
        ending: "succeeded",
        backupRunId: backupId,
        backupSkippedBy: null,
        versionBefore: "1.4.2",
        versionAfter: "1.5.0",
      }),
    );
  });

  it("doesn't start the update after a backup that failed, and says why", async () => {
    await change("update");
    const { updateRunId } = (await read()).runningChange ?? {};
    (await server.connection(1)).end(4);

    expect(await ended(updateRunId ?? "")).toMatchObject({
      ending: "did-not-start",
      reason: "The backup failed with exit code 4.",
    });
    expect((await read()).runningChange).toBeNull();
    expect(server.connections).toHaveLength(1);
  });

  it("doesn't start the update when the alarm went on during its backup", async () => {
    await change("update");
    const { updateRunId } = (await read()).runningChange ?? {};
    const backup = await server.connection(1);
    alarm.on = true;
    backup.end(0);

    expect(await ended(updateRunId ?? "")).toMatchObject({
      ending: "did-not-start",
      reason: "The fire alarm is on.",
    });
  });

  it("updates without a backup only when the user skips it, and records who did", async () => {
    await setCommand("back-up", null);
    await expect(change("update")).rejects.toThrow(/422 .*has no Back up command/);
    expect(await changes()).toEqual([]);

    const runId = await change("update", { skipBackup: true });
    (await server.connection(1)).end(0);

    expect(await ended(runId)).toMatchObject({
      operation: "update",
      backupRunId: null,
      backupSkippedBy: { name: "Ann Lee" },
    });
  });

  it("backs up a Test app only when asked to, and skips nothing otherwise", async () => {
    await send("PUT", `/installed-apps/${id}`, { name: "office", mark: "test" });

    const runId = await change("update");
    (await server.connection(1)).end(0);
    expect(await ended(runId)).toMatchObject({ operation: "update", backupSkippedBy: null });
    await vi.waitFor(async () => expect((await run(runId)).versionAfter).toBe("1.4.2"));

    expect(await run(await change("update", { backUpFirst: true }))).toMatchObject({
      operation: "back-up",
    });
  });

  it("goes on with a change whose connection was lost, once the Server answers again", async () => {
    const runId = await change("restart");
    const first = await server.connection(1);
    first.print("Stopping\n");
    await vi.waitFor(async () => expect((await run(runId)).output).toBe("Stopping\n"));
    first.drop();
    const lost = { since: NOW.toISOString(), triedAt: NOW.toISOString() };
    await vi.waitFor(async () =>
      expect((await read()).runningChange?.connectionLost).toEqual(lost),
    );
    expect((await run(runId)).ending).toBeNull();
    alarm.on = true;

    passes(RETRY_MS);
    const again = await server.connection(2);
    expect(again.request).toBe(`follow restart ${runId}`);
    again.print("Stopping\nStarting\n");
    await vi.waitFor(async () => expect((await read()).runningChange?.connectionLost).toBeNull());
    again.end(0);

    expect(await ended(runId)).toMatchObject({
      ending: "succeeded",
      output: "Stopping\nStarting\n",
    });
  });

  it("keeps what was printed up to a connection's loss, and through one that brings nothing", async () => {
    const runId = await change("restart");
    const first = await server.connection(1);
    first.print("Stopping\n");
    await vi.waitFor(async () => expect((await run(runId)).output).toBe("Stopping\n"));
    first.print("Network down\n");
    first.drop();
    await vi.waitFor(async () =>
      expect((await read()).runningChange?.connectionLost).not.toBeNull(),
    );
    expect((await run(runId)).output).toBe("Stopping\nNetwork down\n");

    passes(RETRY_MS);
    const again = await server.connection(2);
    again.print("");
    await vi.waitFor(async () => expect((await read()).runningChange?.connectionLost).toBeNull());
    expect((await run(runId)).output).toBe("Stopping\nNetwork down\n");
    again.gone();
    await ended(runId);
  });

  it("ends a change Not known when the Server doesn't come back within its time limit", async () => {
    const runId = await change("restart");
    const connection = await server.connection(1);
    connection.print("Stopping\n");
    await vi.waitFor(async () => expect((await run(runId)).output).toBe("Stopping\n"));
    server.isUnreachable = true;
    connection.drop();
    await vi.waitFor(async () =>
      expect((await read()).runningChange?.connectionLost).not.toBeNull(),
    );

    await schedule.advanceBy(10 * MINUTE_MS + RETRY_MS);

    expect(await run(runId)).toMatchObject({
      ending: "not-known",
      reason: expect.stringContaining("may still be running on the Server"),
      output: "Stopping\n",
    });
    expect((await read()).runningChange).toBeNull();
  });

  it("ends a change Not known when the Server restarted under it", async () => {
    const runId = await change("restart");
    (await server.connection(1)).gone();

    expect(await ended(runId)).toMatchObject({ ending: "not-known", exitCode: null });
  });

  it("shows a change cut off by an Office restart as lost, then ends it as it ended", async () => {
    const runId = await change("restart");
    (await server.connection(1)).print("Stopping\n");
    await vi.waitFor(async () => expect((await run(runId)).output).toBe("Stopping\n"));

    await restartAfter(MINUTE_MS);

    const again = await server.connection(2);
    expect(again.request).toBe(`follow restart ${runId}`);
    expect((await read()).runningChange?.connectionLost).not.toBeNull();
    expect((await run(runId)).ending).toBeNull();
    again.end(1);
    expect(await ended(runId)).toMatchObject({ ending: "failed", exitCode: 1 });
  });

  it("asks once more after a restart past the time limit, but starts no update that late", async () => {
    const backupId = await change("update");
    const { updateRunId } = (await read()).runningChange ?? {};
    (await server.connection(1)).print("Copying\n");
    await vi.waitFor(async () => expect((await run(backupId)).output).toBe("Copying\n"));

    await restartAfter(60 * MINUTE_MS);
    (await server.connection(2)).end(0);

    expect(await ended(backupId)).toMatchObject({ ending: "succeeded" });
    expect(await ended(updateRunId ?? "")).toMatchObject({
      ending: "did-not-start",
      reason: "The backup ended while The Office couldn't follow it. Start the update again.",
    });
  });

  it("says why a change didn't start: refused, never reached, or a setup out of date", async () => {
    const refused = await change("restart");
    (await server.connection(1)).refuse("busy");
    expect(await ended(refused)).toMatchObject({
      ending: "did-not-start",
      reason: "Another change of this app is still running on the Server.",
    });

    const cutOff = await change("restart");
    const connection = await server.connection(2);
    connection.fail({ kind: "unreachable", reason: "It went away." });
    await vi.waitFor(async () =>
      expect((await read()).runningChange?.connectionLost).not.toBeNull(),
    );
    passes(RETRY_MS);
    (await server.connection(3)).refuse("no-run");
    expect(await ended(cutOff)).toMatchObject({
      ending: "did-not-start",
      reason: "The connection was lost before the Server started it.",
    });

    server.setUp.delete("restart");
    expect(await ended(await change("restart"))).toMatchObject({
      ending: "did-not-start",
      reason: "The Server doesn't have this command yet. Run the setup again.",
    });
    server.isUnreachable = true;
    expect(await ended(await change("restart"))).toMatchObject({
      ending: "did-not-start",
      reason: "Nothing answers on port 22.",
    });
  });

  it("ends what runs as Not known when its app is removed", async () => {
    const runId = await change("update", { skipBackup: true });
    await server.connection(1);

    await send("DELETE", `/installed-apps/${id}`);

    expect(await run(runId)).toMatchObject({
      ending: "not-known",
      reason: expect.stringContaining("The app was removed while it ran."),
    });
    server.connections[0]?.end(0);
  });

  describe("waited for to its end", () => {
    const asked = { operation: "restart", skipBackup: false, backUpFirst: false } as const;
    const byAnn = askedByUser({ userId: "user-ann", name: "Ann Lee" });

    it("answers Not known when its app is removed", async () => {
      const waited = app.get(InstalledAppChanges).runToItsEnd(id, asked, byAnn);
      const connection = await server.connection(1);

      await send("DELETE", `/installed-apps/${id}`);
      connection.end(0);

      expect(await waited).toMatchObject({ operation: "restart", ending: "not-known" });
    });

    it("answers a run with no end yet when The Office stops, which the next start follows", async () => {
      const waited = app.get(InstalledAppChanges).runToItsEnd(id, asked, byAnn);
      const { runId } = await server.connection(1);

      const restarted = restartAfter(MINUTE_MS);

      expect(await waited).toMatchObject({ id: runId, ending: null });
      await restarted;
      (await server.connection(2)).end(0);
      expect((await ended(runId)).ending).toBe("succeeded");
    });
  });
});
