import { setTimeout as sleep } from "node:timers/promises";
import type { INestApplication } from "@nestjs/common";
import {
  commandsChatSchema,
  installedAppSchema,
  newestReadingSchema,
  notesChangeAnswerSchema,
  projectInstalledAppsSchema,
  recordPageSchema,
  runWithOutputSchema,
  serverInstalledAppListSchema,
  serverSchema,
  statusFieldTrialSchema,
  type InstalledApp,
  type InstalledAppOperation,
  type RecordEntry,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { ManualSchedule } from "../../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../../platform/schedule/schedule.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { DatabaseAnswerMaskRegistry } from "../../../conversations/index.js";
import { InstalledAppsForTools } from "../../application/installed-apps-for-tools.js";
import { InstalledApps } from "../../application/installed-apps.js";
import type { GuardExchange } from "../../domain/guard-answers.js";
import { fingerprintOf } from "../../domain/operations.js";
import { ANOTHER_ED25519_KEY, ED25519_KEY } from "../../domain/server.fixtures.js";
import type { ServerAnswer } from "../../domain/server.js";
import { SETUP_VERSION } from "../../domain/server-setup.js";
import {
  ChatsWithDevops,
  installedAppStandIns,
  KeysInMemory,
  SwitchedAlarm,
} from "../../installed-apps.fixtures.js";
import { InstalledAppsModule } from "../../installed-apps.module.js";
import { ServerConnections, type GuardTarget } from "../../ports/server-connections.js";
import { InstalledAppDatabaseAnswerMask } from "../conversations/installed-app-database-answer-mask.js";

const NOW = new Date("2026-12-24T10:00:00.000Z");
const MINUTE_MS = 60_000;

/** A Server with the setup of the commands it was given, whose commands print what is set here. */
class ServerWithGuard extends ServerConnections {
  readonly requests: string[] = [];
  readonly accounts = new Set<string>();
  setUp: Partial<Record<InstalledAppOperation, string>> | undefined;
  output = "";
  exitCode = 0;
  failure: GuardExchange | undefined;
  /** Whether the second account, Full access's, is on the Server. */
  hasFullAccess = false;
  private held: Promise<void> | undefined;
  private letGo: (() => void) | undefined;

  hostKeys(): Promise<ServerAnswer> {
    return Promise.resolve({ kind: "answered", hostKeys: [ED25519_KEY] });
  }

  /** Has every answer wait until `answerNow`. */
  hold(): void {
    this.held = new Promise((resolve) => {
      this.letGo = resolve;
    });
  }

  answerNow(): void {
    this.letGo?.();
  }

  async ask({ account, keyOf }: GuardTarget, request: string): Promise<GuardExchange> {
    this.requests.push(request);
    this.accounts.add(account);
    await this.held;
    if (this.failure) return this.failure;
    if (keyOf === "full-access") {
      return this.hasFullAccess && request === "check"
        ? answered("check", "")
        : { kind: "not-let-in" };
    }
    if (this.setUp === undefined) return { kind: "not-let-in" };
    if (request === "check") {
      const lines = Object.entries(this.setUp).map(
        ([operation, line]) => `${operation} ${fingerprintOf({ ...COMMAND, line })}\n`,
      );
      return answered("check", lines.join(""));
    }
    const ending = `${this.output}\nthe-office-guard ended ${this.exitCode}\n`;
    return answered("started", ending);
  }
}

function answered(word: string, rest: string): GuardExchange {
  const firstLine = `the-office-guard ${SETUP_VERSION} ${word}`;
  return { kind: "answered", firstLine, rest, cutBytes: 0, timedOut: false };
}

const COMMAND = { line: "office status", runAs: "account", timeLimitSeconds: 30 } as const;

let app: INestApplication;
let database: FreshTestDatabase;
let url: string;
let server: ServerWithGuard;
let alarm: SwitchedAlarm;
let keys: KeysInMemory;
let chats: ChatsWithDevops;
let schedule: ManualSchedule;
let serverId: string;

async function send(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return response.status === 204 ? undefined : response.json();
}

async function add(name = "home-server"): Promise<InstalledApp> {
  const added = await send("POST", "/projects/the-office/installed-apps", { serverId, name });
  return installedAppSchema.parse(added);
}

async function read(id: string): Promise<InstalledApp> {
  return installedAppSchema.parse(await send("GET", `/installed-apps/${id}`));
}

async function setCommand(id: string, line: string, operation = "status"): Promise<InstalledApp> {
  const path = `/installed-apps/${id}/commands/${operation}`;
  return installedAppSchema.parse(await send("PUT", path, { command: { ...COMMAND, line } }));
}

async function readingOf(id: string, onlyIfOld = false, operation = "status") {
  const path = `/installed-apps/${id}/readings/${operation}`;
  return newestReadingSchema.parse(await send("POST", path, { onlyIfOld }));
}

async function readStatus(id: string, onlyIfOld = false) {
  return (await readingOf(id, onlyIfOld)).run;
}

async function record(id: string, query = ""): Promise<RecordEntry[]> {
  return recordPageSchema.parse(await send("GET", `/installed-apps/${id}/record${query}`)).rows;
}

beforeEach(async () => {
  server = new ServerWithGuard();
  alarm = new SwitchedAlarm();
  keys = new KeysInMemory();
  chats = new ChatsWithDevops();
  schedule = new ManualSchedule();
  schedule.setTime(NOW);
  database = await freshTestDatabase();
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
      ...installedAppStandIns({ alarm, keys, chats }),
    ],
  });
  app = started.app;
  url = `${started.url}/api`;
  const home = { name: "home-server", address: "home-server.lan" };
  serverId = serverSchema.parse(await send("POST", "/servers", home)).id;
  await send("POST", `/servers/${serverId}/host-key-confirmation`, {
    fingerprint: ED25519_KEY.fingerprint,
  });
});

afterEach(async () => {
  await app.close();
  await database.drop();
});

describe("the Installed apps' routes", { timeout: 30_000 }, () => {
  it("adds a Server to a Project as Production, with a key and nothing set", async () => {
    const added = await add();

    expect(added).toMatchObject({
      projectId: "the-office",
      name: "home-server",
      mark: "production",
      server: { id: serverId, state: "reachable" },
      setup: { state: "not-set-up", checkedAt: null },
      commands: { status: null, logs: null, restart: null, "back-up": null, update: null },
      operationsWithCommand: [],
      notes: { text: "" },
      addedBy: { name: "Ann Lee" },
    });
    expect(added.account).toMatch(/^office-home-server-[a-z0-9]{4}$/);
    expect(added.key.fingerprint).toBe(ED25519_KEY.fingerprint);
    expect([...keys.held.keys()]).toEqual([added.id]);
    expect(await record(added.id)).toMatchObject([
      { what: "Installed app", from: null, to: "home-server on home-server, Production" },
    ]);
    const everywhere = serverInstalledAppListSchema.parse(await send("GET", "/installed-apps"));
    expect(everywhere).toMatchObject([{ id: added.id, projectName: "The Office" }]);
  });

  it("refuses a Project or a Server not there, and a name taken in the Project", async () => {
    await add();

    await expect(add("Home-Server")).rejects.toThrow("422");
    await expect(
      send("POST", "/projects/none/installed-apps", { serverId, name: "x" }),
    ).rejects.toThrow("404");
    await expect(
      send("POST", "/projects/the-office/installed-apps", {
        serverId: "00000000-0000-4000-8000-000000000001",
        name: "x",
      }),
    ).rejects.toThrow("404");
    expect(keys.held.size).toBe(1);
  });

  it("removes one with its key, keeps its record, and lets the Server go only then", async () => {
    const { id, removalCommand } = await add();
    await expect(send("DELETE", `/servers/${serverId}`)).rejects.toThrow("home-server");

    await send("DELETE", `/installed-apps/${id}`);

    expect(keys.held.size).toBe(0);
    const project = await send("GET", "/projects/the-office/installed-apps");
    expect(projectInstalledAppsSchema.parse(project)).toMatchObject({
      apps: [],
      removed: [{ id, name: "home-server", removedBy: { name: "Ann Lee" }, removalCommand }],
    });
    expect(await record(id)).toHaveLength(2);
    await expect(read(id)).rejects.toThrow("404");
    await send("DELETE", `/servers/${serverId}`);
  });

  it("reads version and health from the status, its output masked", async () => {
    const { id } = await add();
    await setCommand(id, COMMAND.line);
    server.setUp = { status: COMMAND.line };
    server.output = "Version: 1.4.2\nuses project-secret-value\npassword=hunter22";

    const run = await readStatus(id);

    expect(run).toMatchObject({
      operation: "status",
      commandLine: COMMAND.line,
      ending: "succeeded",
      exitCode: 0,
      by: { kind: "user", name: "Ann Lee" },
    });
    expect(run?.output).toBe("Version: 1.4.2\nuses [secret TOKEN]\npassword=[hidden]");
    expect(await read(id)).toMatchObject({
      setup: { state: "set-up", checkedAt: NOW.toISOString() },
      status: { version: "1.4.2", versionLine: 0, health: "not-known" },
    });
    expect(server.requests.at(-1)).toBe(`status ${fingerprintOf(COMMAND)}`);
    const kept = await send("GET", `/installed-apps/${id}/record/${run?.id}`);
    expect(runWithOutputSchema.parse(kept)).toEqual(run);

    const fields = { versionFollows: "uses", healthyTexts: ["Version"], unhealthyTexts: [] };
    const trial = await send("POST", `/installed-apps/${id}/status-field-trials`, fields);
    expect(statusFieldTrialSchema.parse(trial).reading).toMatchObject({
      version: null,
      health: "healthy",
    });
  });

  it("holds a changed command until the setup is run again, and never runs the earlier one", async () => {
    const { id } = await add();
    await setCommand(id, COMMAND.line);
    server.setUp = { status: COMMAND.line };
    server.output = "Version: 1.4.2";
    const earlier = await readStatus(id);

    expect(await setCommand(id, "office status --long")).toMatchObject({
      setup: { state: "out-of-date", outOfDate: ["status"] },
    });
    server.requests.length = 0;
    const later = new Date(NOW.getTime() + MINUTE_MS);
    schedule.setTime(later);
    expect(await readingOf(id)).toEqual({
      run: earlier,
      failure: {
        at: later.toISOString(),
        reason: "The Server still has the earlier command. Run the setup again.",
      },
    });
    const [held] = await record(id, "?show=status-and-logs");
    expect(held).toMatchObject({ ending: "did-not-start", hasOutput: false });
    expect(server.requests).toEqual(["check"]);
    expect(await read(id)).toMatchObject({
      status: { version: "1.4.2" },
      statusFailure: { reason: expect.stringContaining("Run the setup again") },
    });

    server.setUp = { status: "office status --long" };
    const checked = await send("POST", `/installed-apps/${id}/setup-check`);
    expect(installedAppSchema.parse(checked).setup.state).toBe("set-up");
  });

  it("shares a running reading, but not with one asked for after its command changed", async () => {
    const { id } = await add();
    await setCommand(id, "office status");
    server.hold();
    const readings = [readStatus(id), readStatus(id)];
    await vi.waitFor(() => expect(server.requests).toEqual(["check"]));

    await setCommand(id, "office status --new");
    readings.push(readStatus(id));
    await vi.waitFor(() => expect(server.requests).toEqual(["check", "check"]));

    server.answerNow();
    await Promise.all(readings);
    expect(await record(id, "?show=status-and-logs")).toHaveLength(2);
  });

  it("says why nothing ran: no setup, the Server gone, the fire alarm, no command", async () => {
    const { id } = await add();
    await expect(readStatus(id)).rejects.toThrow("No command yet.");
    await setCommand(id, COMMAND.line);

    expect(await readingOf(id)).toMatchObject({
      run: null,
      failure: { reason: "Run the setup on the Server first." },
    });
    server.failure = { kind: "unreachable", reason: "Nothing answers on port 22." };
    schedule.setTime(new Date(NOW.getTime() + MINUTE_MS));
    expect(await readingOf(id)).toMatchObject({
      failure: { reason: "Nothing answers on port 22." },
    });
    alarm.on = true;
    await expect(readStatus(id)).rejects.toThrow("The fire alarm is on.");
    expect(await record(id, "?show=status-and-logs")).toHaveLength(2);
  });

  it("reads by itself only what is set up and older than 5 minutes", async () => {
    const { id } = await add();
    await setCommand(id, COMMAND.line);
    expect(await readStatus(id, true)).toBeNull();
    expect(server.requests).toEqual([]);

    server.setUp = { status: COMMAND.line };
    const first = await readStatus(id);
    schedule.setTime(new Date(NOW.getTime() + 4 * MINUTE_MS));
    expect((await readStatus(id, true))?.id).toBe(first?.id);

    schedule.setTime(new Date(NOW.getTime() + 6 * MINUTE_MS));
    const second = await readStatus(id, true);
    expect(second?.id).not.toBe(first?.id);
    expect(second?.by).toEqual({ kind: "office" });
  });

  it("reads for a Shelf tool at most once every 5 minutes, telling nothing of the Server", async () => {
    const { id, account } = await add();
    await setCommand(id, COMMAND.line);
    await setCommand(id, "office logs", "logs");
    server.setUp = { status: COMMAND.line, logs: "office logs" };
    const address = "home-server.lan";
    server.output = `Version: 1.4.2 on ${address} as ${account}`;
    const forTools = app.get(InstalledAppsForTools);
    const watch = { id: "7d1f0a52-6a3e-4f0c-9b1e-3f5a2f0c7d11", name: "App watch" };
    const radar = { id: "8d1f0a52-6a3e-4f0c-9b1e-3f5a2f0c7d11", name: "Radar" };

    const [first, atOnce] = await Promise.all([
      forTools.status(id, watch),
      forTools.status(id, watch),
    ]);
    expect(first).toEqual(atOnce);
    expect(first).toMatchObject({ readAt: NOW, ending: "succeeded", version: "1.4.2" });
    expect(first.output).toContain("Version: 1.4.2 on [hidden] as [hidden]");

    // Neither the user's reading since nor another tool's replaces what this one is answered.
    schedule.setTime(new Date(NOW.getTime() + 4 * MINUTE_MS));
    server.output = "Version: 1.5.0";
    await readStatus(id);
    await forTools.status(id, radar);
    expect(await forTools.status(id, watch)).toEqual(first);

    schedule.setTime(new Date(NOW.getTime() + 6 * MINUTE_MS));
    expect(await forTools.status(id, watch)).toMatchObject({ version: "1.5.0" });
    server.failure = { kind: "unreachable", reason: `Nothing answers at ${address} on port 22.` };
    expect(await forTools.logs(id, watch)).toMatchObject({
      ending: "did-not-start",
      reason: "Nothing answers at [hidden] on its port.",
      output: null,
    });

    const entries = await record(id, "?show=status-and-logs");
    expect(entries.filter(({ by }) => by.kind === "tool" && by.name === "App watch")).toHaveLength(
      3,
    );
  });

  it("tells a Shelf tool no name that is the Server's address", async () => {
    await add("home-server.lan");
    await add("Radar");
    const apps = await app.get(InstalledAppsForTools).list();
    expect(apps.map(({ name }) => name).toSorted()).toEqual(["Radar", "[hidden]"]);
  });

  it("says why the logs read as they are opened didn't come, until they do", async () => {
    const { id } = await add();
    await setCommand(id, "office logs", "logs");
    server.setUp = { logs: "office logs" };
    server.output = "started";
    const { run } = await readingOf(id, false, "logs");
    schedule.setTime(new Date(NOW.getTime() + 6 * MINUTE_MS));
    server.failure = { kind: "unreachable", reason: "Nothing answers on port 22." };

    const opened = await readingOf(id, true, "logs");

    expect(opened).toMatchObject({ run, failure: { reason: "Nothing answers on port 22." } });
    const newest = await send("GET", `/installed-apps/${id}/readings/logs`);
    expect(newestReadingSchema.parse(newest)).toEqual(opened);

    server.failure = undefined;
    schedule.setTime(new Date(NOW.getTime() + 7 * MINUTE_MS));
    expect((await readingOf(id, false, "logs")).failure).toBeNull();
  });

  it("hides a Text to hide in what was kept before too, and never sends it back", async () => {
    const { id } = await add();
    await setCommand(id, COMMAND.line);
    server.setUp = { status: COMMAND.line };
    server.output = "the door code is 445566";
    await readStatus(id);

    const text = { name: "Door code", value: "445566" };
    const hiding = JSON.stringify(await send("POST", `/installed-apps/${id}/texts-to-hide`, text));
    expect(hiding).toContain("Door code");
    expect(hiding).not.toContain("445566");
    const newest = await send("GET", `/installed-apps/${id}/readings/status`);
    expect(newestReadingSchema.parse(newest).run?.output).toBe("the door code is [hidden]");
    expect(JSON.stringify(await record(id))).not.toContain("445566");

    const [{ id: textId } = { id: "" }] = (await read(id)).textsToHide;
    await send("DELETE", `/installed-apps/${id}/texts-to-hide/${textId}`);
    expect((await read(id)).textsToHide).toEqual([]);
  });

  it("holds Notes with a secret once", async () => {
    const { id } = await add();
    const text = "In /opt/app\npassword: hunter22";

    const held = await send("PUT", `/installed-apps/${id}/notes`, { text });
    expect(notesChangeAnswerSchema.parse(held)).toEqual({ saved: false, secretOnLine: 2 });
    expect((await read(id)).notes.text).toBe("");

    await send("PUT", `/installed-apps/${id}/notes`, { text, evenWithSecret: true });
    expect((await read(id)).notes).toMatchObject({ text, changedBy: { name: "Ann Lee" } });
  });

  it("lets Agents do nothing until the user sets it, each setting changed an entry", async () => {
    const { id, permissions } = await add();
    const nothing = {
      status: "off",
      logs: "off",
      restart: "off",
      "back-up": "off",
      update: "off",
      "any-command": "off",
    };
    expect(permissions).toEqual(nothing);

    const set = { ...nothing, status: "allowed", restart: "asked-first" };
    await send("PUT", `/installed-apps/${id}/permissions`, { permissions: set });

    expect((await read(id)).permissions).toEqual(set);
    const entries = await record(id, "?show=settings");
    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ what: "Status · Agents", from: "Off", to: "Allowed" }),
        expect.objectContaining({ what: "Restart · Agents", from: "Off", to: "Asked first" }),
      ]),
    );
    expect(entries).toHaveLength(3);
  });

  it("turns Full access on only once confirmed, and on in both places, and off alone", async () => {
    const { id } = await add();
    const neighbour = await add("next-door");
    const permissions = { ...(await read(id)).permissions, "any-command": "asked-first" };
    const turnOn = (fullAccessConfirmation?: object) =>
      send("PUT", `/installed-apps/${id}/permissions`, { permissions, fullAccessConfirmation });

    await expect(turnOn()).rejects.toThrow("Confirm Full access first");
    // Both are Production.
    await expect(turnOn({})).rejects.toThrow("Type the Server's name");
    await expect(turnOn({ serverName: "other" })).rejects.toThrow("Type the Server's name");
    expect(keys.fullAccess.has(id)).toBe(false);
    expect((await read(id)).fullAccess).toBe("off");

    const { server: on } = await read(id);
    const waiting = installedAppSchema.parse(await turnOn({ serverName: on.name }));
    expect(waiting.fullAccess).toBe("waiting-for-the-server");
    expect(waiting.fullAccessTurnedOn?.setupCommand).toContain(`${waiting.account}-full`);
    expect(keys.fullAccess.has(id)).toBe(true);
    const check = () => send("POST", `/installed-apps/${id}/full-access/check`);
    await check();
    expect((await read(id)).fullAccess).toBe("waiting-for-the-server");
    expect((await read(neighbour.id)).reachedWithFullAccessBy).toEqual([]);

    server.hasFullAccess = true;
    await check();
    expect(await read(id)).toMatchObject({ fullAccess: "on", reachedWithFullAccessBy: [] });
    expect((await read(neighbour.id)).reachedWithFullAccessBy).toEqual([
      { id, projectId: "the-office", projectName: "The Office", name: waiting.name },
    ]);

    const off = installedAppSchema.parse(await send("DELETE", `/installed-apps/${id}/full-access`));
    expect(off).toMatchObject({ fullAccess: "off", fullAccessTurnedOn: null });
    expect(off.permissions["any-command"]).toBe("off");
    expect(off.fullAccessRemovalCommand).toContain(`${waiting.account}-full`);
    expect(keys.fullAccess.has(id)).toBe(false);
    expect((await read(neighbour.id)).reachedWithFullAccessBy).toEqual([]);
    await expect(check()).rejects.toThrow("Full access is off");
    const settings = (await record(id, "?show=settings")).filter(
      (entry) => entry.kind === "setting" && entry.what === "Full access",
    );
    expect(settings).toHaveLength(3);

    await send("DELETE", `/installed-apps/${id}`);
    const { removed } = projectInstalledAppsSchema.parse(
      await send("GET", "/projects/the-office/installed-apps"),
    );
    expect(removed[0]?.fullAccessRemovalCommand).toContain(`${waiting.account}-full`);
  });

  it("makes a new key, which the Server needs the setup for again", async () => {
    const { id, key } = await add();
    server.setUp = {};
    await send("POST", `/installed-apps/${id}/setup-check`);
    expect((await read(id)).setup.state).toBe("set-up");

    const replaced = installedAppSchema.parse(await send("POST", `/installed-apps/${id}/key`));

    expect(replaced.key.fingerprint).not.toBe(key.fingerprint);
    expect(replaced.setup.state).toBe("not-set-up");
  });

  it("leaves no key behind when it is removed while a new one is made", async () => {
    const { id } = await add();
    let finishKey: (() => void) | undefined;
    const making = vi.spyOn(keys, "make").mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (finishKey = resolve));
      keys.held.set(id, ANOTHER_ED25519_KEY);
      return ANOTHER_ED25519_KEY;
    });

    const replacing = send("POST", `/installed-apps/${id}/key`);
    await vi.waitFor(() => expect(making).toHaveBeenCalled());
    const removing = send("DELETE", `/installed-apps/${id}`);
    // Long enough for a removal that doesn't wait for the key to be over.
    await Promise.race([removing, sleep(200)]);
    finishKey?.();
    await Promise.all([replacing, removing]);

    expect(keys.held.has(id)).toBe(false);
  });

  it("hides in the database's answers its Server's address, its accounts and its Texts to hide", async () => {
    const { id, account } = await add();
    await send("POST", `/installed-apps/${id}/texts-to-hide`, { name: "PIN", value: "493-771" });
    const masks = new DatabaseAnswerMaskRegistry();
    new InstalledAppDatabaseAnswerMask(
      masks,
      app.get(InstalledApps, { strict: false }),
    ).onModuleInit();

    const { mask } = await masks.current();

    expect(mask(`ssh ${account}@home-server.lan --pin 493-771 on home-server`)).toBe(
      "ssh [hidden]@[hidden] --pin [hidden] on home-server",
    );
  });

  it("changes its name and mark, and refuses Status fields on another operation", async () => {
    const { id } = await add();

    const changed = await send("PUT", `/installed-apps/${id}`, { name: "nas", mark: "test" });
    expect(changed).toMatchObject({ name: "nas", mark: "test" });
    expect(await record(id, "?show=settings")).toHaveLength(3);
    await expect(
      send("PUT", `/installed-apps/${id}/commands/logs`, {
        command: null,
        statusFields: { versionFollows: "", healthyTexts: [], unhealthyTexts: [] },
      }),
    ).rejects.toThrow("400");
  });

  it("opens a chat to propose its commands, its message naming the Server and nothing else of it", async () => {
    const { id, account, key } = await add();
    await setCommand(id, COMMAND.line);
    await setCommand(id, "ping home-server.lan", "logs");

    const opened = await send("POST", `/installed-apps/${id}/commands-chat`);

    const { draft, ...chat } = commandsChatSchema.parse(opened);
    expect(chat).toEqual({ roleKey: "devops", threadId: "thread-1" });
    expect(chats.titles).toEqual(["Propose commands: home-server"]);
    expect(draft).toContain(`home-server (id ${id}): the Project The Office (id the-office)`);
    expect(draft).toContain("on the Server home-server, Production.");
    expect(draft).toContain("- Status: office status (as the app's account, at most 30 seconds)");
    expect(draft).toContain("- Restart: no command yet");
    for (const hidden of ["home-server.lan", account, key.fingerprint]) {
      expect(draft).not.toContain(hidden);
    }
  });

  it("opens no chat while nobody onboards Projects, nor for an app not there", async () => {
    const { id } = await add();
    chats.refusal = "Nobody onboards Projects yet.";

    await expect(send("POST", `/installed-apps/${id}/commands-chat`)).rejects.toThrow(
      /422 .*Nobody onboards Projects yet\./,
    );
    await expect(send("POST", `/installed-apps/${serverId}/commands-chat`)).rejects.toThrow("404");
  });

  it("forgets Status and Logs after 30 days, and keeps the settings", async () => {
    const { id } = await add();
    await setCommand(id, COMMAND.line);
    server.setUp = { status: COMMAND.line };
    await readStatus(id);
    schedule.setTime(new Date(NOW.getTime() + 31 * 24 * 60 * MINUTE_MS));
    await readStatus(id);

    await schedule.runDaily("installed-app-records");

    expect(await record(id, "?show=status-and-logs")).toHaveLength(1);
    expect(await record(id, "?show=settings")).toHaveLength(2);
  });
});
