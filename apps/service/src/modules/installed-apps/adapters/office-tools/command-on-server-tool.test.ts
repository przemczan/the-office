import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { answeredApproval, officeToolRulingsOver } from "../../../conversations/index.fixtures.js";
import { DecisionAnswered } from "../../../conversations/index.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeToolCall } from "../../../engine/index.js";
import { AnyCommands } from "../../application/any-commands.js";
import { FullAccessSwitch } from "../../application/full-access-switch.js";
import { InstalledApps } from "../../application/installed-apps.js";
import { NotesRead } from "../../application/notes-read.js";
import { ServerQuestions } from "../../application/server-questions.js";
import { Servers } from "../../application/servers.js";
import type { GuardExchange } from "../../domain/guard-answers.js";
import type { OperationEntry } from "../../domain/record.js";
import { ED25519_KEY } from "../../domain/server.fixtures.js";
import type { ServerAnswer } from "../../domain/server.js";
import {
  DwightsSessions,
  installedAppStandIns,
  SwitchedAlarm,
} from "../../installed-apps.fixtures.js";
import { InstalledAppsModule } from "../../installed-apps.module.js";
import { InstalledAppRepository } from "../../ports/installed-app-repository.js";
import {
  ServerConnections,
  type AskOptions,
  type GuardTarget,
} from "../../ports/server-connections.js";
import { CallsOnApps } from "./calls-on-apps.js";
import { CommandOnServerTool, RUN_COMMAND_ON_SERVER_TOOL } from "./command-on-server-tool.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const GIVEN = { command: "docker ps -a", why: "To see what runs." };
const MAY_STILL_RUN = "It may still be running on the Server.";

/** A Server whose second account runs each command to its end at once, or until it is stopped. */
class ServerWithFullAccess extends ServerConnections {
  readonly ran: { readonly account: string; readonly command: string | undefined }[] = [];
  isSetUp = true;
  goesOn = false;
  timesOut = false;
  /** Told as a command that goes on begins. */
  hasBegun: () => void = () => undefined;

  hostKeys(): Promise<ServerAnswer> {
    return Promise.resolve({ kind: "answered", hostKeys: [ED25519_KEY] });
  }

  ask(
    { account, address, keyOf }: GuardTarget,
    request: string,
    _timeLimitSeconds: number,
    { inputLine, signal }: AskOptions = {},
  ): Promise<GuardExchange> {
    if (keyOf !== "full-access" || !this.isSetUp) return Promise.resolve({ kind: "not-let-in" });
    if (request === "check") return Promise.resolve(answered("check", ""));
    this.ran.push({ account, command: inputLine });
    const printed = `On ${address} as ${account}, password=hunter2 project-secret-value text-to-hide\n`;
    if (this.timesOut) return Promise.resolve({ ...answered("started", printed), timedOut: true });
    if (!this.goesOn) {
      return Promise.resolve(answered("started", `${printed}\nthe-office-guard ended 0\n`));
    }
    return new Promise((resolve) => {
      signal?.addEventListener("abort", () => resolve(answered("started", printed)));
      this.hasBegun();
    });
  }
}

function answered(word: string, rest: string) {
  const firstLine = `the-office-guard 1 ${word}`;
  return { kind: "answered", firstLine, rest, cutBytes: 0, timedOut: false } as const;
}

let application: INestApplication;
let database: FreshTestDatabase;
let apps: InstalledApps;
let fullAccess: FullAccessSwitch;
let serverId: string;
let id: string;
let session: string;
let count = 0;
const registry = new OfficeToolRegistry();
const server = new ServerWithFullAccess();
const alarm = new SwitchedAlarm();
const sessions = new DwightsSessions();

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app: application } = await startTestApplication({
    database: { url: database.url },
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      InstalledAppsModule.register({ imports: [] }),
    ],
    overrides: [
      { provide: ServerConnections, useValue: server },
      ...installedAppStandIns({ alarm }),
    ],
  }));
  apps = application.get(InstalledApps);
  fullAccess = application.get(FullAccessSwitch);
  new CommandOnServerTool(
    registry,
    apps,
    application.get(ServerQuestions),
    application.get(AnyCommands),
    sessions,
    new CallsOnApps(apps, sessions, new NotesRead()),
  ).onModuleInit();
  const servers = application.get(Servers);
  const added = await servers.add({ name: "home-server", address: "nas.lan", port: 2222 }, ANN);
  serverId = added.id;
  await servers.confirmHostKey(serverId, ED25519_KEY.fingerprint, ANN);
});

afterAll(async () => {
  await application.close();
  await database.drop();
});

beforeEach(async () => {
  count += 1;
  session = `session-${count}`;
  server.ran.length = 0;
  Object.assign(server, { isSetUp: true, goesOn: false, timesOut: false });
  alarm.on = false;
  const given = { serverId, name: `trial-${count}`, mark: "test" } as const;
  id = (await apps.add("the-office", given, ANN)).app.id;
});

async function turnOn(permission: "allowed" | "asked-first" = "allowed"): Promise<void> {
  const confirmation = { serverName: "home-server" };
  await fullAccess.changePermissions(id, { "any-command": permission }, confirmation, ANN);
  await fullAccess.check(id, ANN);
}

function tool() {
  const [found] = registry.named([RUN_COMMAND_ON_SERVER_TOOL], RUN_EVERY_CALL);
  if (found === undefined) throw new Error("The tool isn't registered.");
  return found;
}

function inputOf(more: object = {}) {
  return tool().input.parse({ installedAppId: id, ...GIVEN, ...more });
}

function check(): Promise<string | undefined> {
  return Promise.resolve(tool().authority?.check?.(inputOf(), anOfficeToolCall(session)));
}

async function approval(more: object = {}) {
  const asked = await tool().authority?.approvalOf?.(inputOf(more), anOfficeToolCall(session));
  if (asked === undefined) throw new Error("The tool tells of no approval.");
  return asked;
}

function run(call: Partial<OfficeToolCall>, more: object = {}) {
  return tool().run(inputOf(more), { ...anOfficeToolCall(session), ...call });
}

async function commands(): Promise<readonly OperationEntry[]> {
  const { rows } = await apps.record(id, "any-command", { after: undefined, size: 50 });
  const entries = await Promise.all(rows.map((row) => apps.run(id, row.id)));
  return entries.filter((entry) => entry !== undefined);
}

/** Starts a command that goes on, and answers its result to wait for once it runs. */
async function started() {
  server.goesOn = true;
  const { boundTo } = await approval();
  const begun = new Promise<void>((resolve) => {
    server.hasBegun = resolve;
  });
  const result = run({ ruledOn: boundTo });
  await begun;
  return { result };
}

describe("any command on a Server for Agents", { timeout: 30_000 }, () => {
  it("runs by the second account, masked, and is recorded whole", async () => {
    await turnOn();
    await apps.addTextToHide(id, { name: "Text", value: "text-to-hide" }, ANN);
    const { account } = (await apps.get(id)).app;

    const { isError, text } = await run({ ruledOn: (await approval()).boundTo });

    expect(isError).toBe(false);
    expect(server.ran).toEqual([{ account: `${account}-full`, command: GIVEN.command }]);
    for (const hidden of ["nas.lan", account, "hunter2", "project-secret-value", "text-to-hide"]) {
      expect(text).not.toContain(hidden);
    }
    const [entry] = await commands();
    expect(entry).toMatchObject({
      operation: "any-command",
      commandLine: GIVEN.command,
      why: GIVEN.why,
      runAs: "root",
      ending: "succeeded",
      exitCode: 0,
      by: { name: "Dwight", threadId: session },
    });
    expect(entry?.output).toContain("On nas.lan");
    expect(entry?.output).not.toMatch(/hunter2|project-secret-value|text-to-hide/);
    // A change is a Restart, a Back up or an Update; a command has a filter of its own.
    const changes = await apps.record(id, "changes", { after: undefined, size: 50 });
    expect(changes.rows).toEqual([]);
  });

  it("keeps a setting saved just before Full access is turned off", async () => {
    await turnOn();
    const saved = { restart: "off", "any-command": "allowed" } as const;

    await Promise.all([
      fullAccess.changePermissions(id, saved, undefined, ANN),
      fullAccess.turnOff(id, ANN),
    ]);

    expect((await apps.get(id)).app.permissions).toEqual({ ...saved, "any-command": "off" });
  });

  it("is refused while it is Off, recorded with the command, and until the Server is set up", async () => {
    expect(await check()).toBe(`There is no Installed app "${id}".`);
    expect(await commands()).toMatchObject([
      { ending: "refused", commandLine: GIVEN.command, why: GIVEN.why, runAs: "root" },
    ]);

    await fullAccess.changePermissions(id, { "any-command": "allowed" }, {}, ANN);
    expect(await check()).toContain("Full access waits for the Server");
    expect((await run({ ruledOn: (await approval()).boundTo })).isError).toBe(true);
    await fullAccess.check(id, ANN);
    expect(await check()).toBeUndefined();

    server.isSetUp = false;
    expect((await run({ ruledOn: (await approval()).boundTo })).isError).toBe(true);
    expect(server.ran).toEqual([]);
    expect((await commands())[0]).toMatchObject({ ending: "did-not-start" });
    expect(await check()).toContain("Full access waits for the Server");
  });

  it("shows the user the exact command, and what else it reaches", async () => {
    await turnOn("asked-first");
    const asked = await approval({ command: "cat /srv/nas.lan.log", timeLimitMinutes: 60 });

    expect(asked.usersAlone).toBe(true);
    expect(asked.facts).toContainEqual(
      expect.objectContaining({ label: "Command", value: "cat /srv/nas.lan.log" }),
    );
    expect(asked.facts).toContainEqual({ label: "Runs as", value: "root" });
    expect(asked.facts).toContainEqual({ label: "Time limit", value: "60 minutes" });
    expect(asked.warning).toContain("trial-1 of The Office (Test)");
    expect(asked.warning).not.toContain(`trial-${count} of`);
  });

  it("takes one visible line, for 60 minutes at most", () => {
    const { input } = tool();
    const takes = (more: object) =>
      input.safeParse({ installedAppId: id, ...GIVEN, ...more }).success;
    expect(takes({})).toBe(true);
    expect(takes({ command: "ls\nrm -r /" })).toBe(false);
    expect(takes({ command: "ls \u202e# tfel" })).toBe(false);
    expect(takes({ command: " " })).toBe(false);
    expect(takes({ timeLimitMinutes: 61 })).toBe(false);
  });

  it("is refused once its permission changed since the ruling, or without one", async () => {
    await turnOn("asked-first");
    const call = { ruledOn: (await approval()).boundTo, allowedBy: ANN };
    await fullAccess.changePermissions(id, { "any-command": "allowed" }, {}, ANN);

    expect((await run(call)).isError).toBe(true);
    expect((await run({})).isError).toBe(true);
    expect(server.ran).toEqual([]);
  });

  it.each<[string, () => unknown]>([
    ["the session's stop", () => sessions.stop(session)],
    ["the fire alarm's ASAP", () => alarm.soundAsap()],
    ["Full access turned off", () => fullAccess.turnOff(id, ANN)],
    ["the app's removal", () => apps.remove(id, ANN)],
  ])("ends with %s, saying it may still run", async (_what, stop) => {
    await turnOn();
    const { result } = await started();
    expect((await commands())[0]).toMatchObject({ ending: null, endedAt: null });

    await stop();

    const { isError, text } = await result;
    expect(isError).toBe(true);
    expect(text).toContain(MAY_STILL_RUN);
    const [entry] = await commands();
    expect(entry).toMatchObject({ ending: "not-known" });
    expect(entry?.reason).toContain(MAY_STILL_RUN);
    expect(entry?.output).toContain("On nas.lan");
  });

  it("ends at its time limit, saying it may still run", async () => {
    await turnOn();
    server.timesOut = true;
    const { boundTo } = await approval({ timeLimitMinutes: 5 });

    await run({ ruledOn: boundTo }, { timeLimitMinutes: 5 });

    expect((await commands())[0]).toMatchObject({
      ending: "not-known",
      reason: `It ran past its time limit of 5 minutes. ${MAY_STILL_RUN}`,
    });
  });

  it("ends in the record as Not known after The Office stopped while it ran", async () => {
    await turnOn();
    const { result } = await started();
    const left = { ending: "not-known", reason: "The Office stopped." };

    await application.get(InstalledAppRepository).endCommandsLeft(new Date(), left.reason);

    expect((await commands())[0]).toMatchObject(left);
    sessions.stop(session);
    await result;
    expect((await commands())[0]).toMatchObject(left);
  });

  it("records a call the Role card refuses, and one the user denies", async () => {
    await turnOn("asked-first");
    await tool().authority?.whenNever?.(inputOf(), anOfficeToolCall(session));
    const { rulings, opened } = officeToolRulingsOver(registry, {
      setting: { kind: "allowed" },
      switchKey: "anyCommand",
    });
    const [ruled] = registry.named([RUN_COMMAND_ON_SERVER_TOOL], rulings);
    await ruled?.run(inputOf(), anOfficeToolCall(session));
    const [asked] = opened;
    if (asked === undefined) throw new Error("Nothing was asked.");
    const thread = { id: "thread-1" } as DecisionAnswered["thread"];
    const denied = answeredApproval(asked, 1, { user: ANN });

    await application.get(EventBus).publish(new DecisionAnswered(thread, denied, new Date()));

    expect(await commands()).toMatchObject([
      { ending: "refused", commandLine: GIVEN.command, reason: "Denied by Ann Lee." },
      { ending: "refused", commandLine: GIVEN.command, by: { threadId: session } },
    ]);
    expect(server.ran).toEqual([]);
  });
});
