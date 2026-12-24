import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { ProposalRefused } from "../../../conversations/index.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry } from "../../../engine/index.js";
import type { RoleCards } from "../../../people/index.js";
import { CommandChats } from "../../application/command-chats.js";
import { InstalledApps } from "../../application/installed-apps.js";
import { Servers } from "../../application/servers.js";
import { PROPOSE_COMMANDS_TOOL } from "../../domain/commands-chat.js";
import { ED25519_KEY } from "../../domain/server.fixtures.js";
import { installedAppStandIns } from "../../installed-apps.fixtures.js";
import { InstalledAppsModule } from "../../installed-apps.module.js";
import { ServerConnections } from "../../ports/server-connections.js";
import { InstalledAppOfficeTools } from "./installed-app-office-tools.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const APPLIED = { user: ANN, proposedBy: "devops" };
const STATUS = { line: "office status", runAs: "account", timeLimitSeconds: 30 } as const;
const RESTART = { line: "systemctl restart office", runAs: "root", source: "docs/install.md" };

const PEOPLE = {
  find: (key: string) =>
    Promise.resolve(key === "devops" ? { card: { name: "Dwight" } } : undefined),
  roleTitle: (key: string) => key,
} as unknown as RoleCards;

let app: INestApplication;
let database: FreshTestDatabase;
let apps: InstalledApps;
let registry: OfficeToolRegistry;
let serverId: string;
let count = 0;
let id: string;
/** The chat opened for the app; a stand-in session's id is its Thread's. */
let chat: string;

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      InstalledAppsModule.register({ imports: [] }),
    ],
    overrides: [
      {
        provide: ServerConnections,
        useValue: {
          hostKeys: () => Promise.resolve({ kind: "answered", hostKeys: [ED25519_KEY] }),
        },
      },
      ...installedAppStandIns(),
    ],
  }));
  apps = app.get(InstalledApps);
  registry = new OfficeToolRegistry();
  new InstalledAppOfficeTools(registry, apps, app.get(CommandChats), PEOPLE).onModuleInit();
  const place = { name: "nas", address: "nas.lan", port: 22 };
  serverId = (await app.get(Servers).add(place, ANN)).id;
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

beforeEach(async () => {
  count += 1;
  const given = { serverId, name: `office-${count}`, mark: "production" } as const;
  id = (await apps.add("the-office", given, ANN)).app.id;
  await apps.changeCommands(id, { status: STATUS }, undefined, ANN);
  chat = (await app.get(CommandChats).open(id)).threadId;
});

function proposing(changes: object): object {
  return { installedAppId: id, why: "Its docs say so.", ...changes };
}

/** What the ruling step asks before it drafts: undefined lets the call through. */
function refusal(input: object, sessionId = chat): Promise<string | undefined> {
  const [tool] = registry.named([PROPOSE_COMMANDS_TOOL], RUN_EVERY_CALL);
  if (tool?.authority?.check === undefined) throw new Error("The tool has no check.");
  return tool.authority.check(tool.input.parse(input), anOfficeToolCall(sessionId));
}

async function draft(input: object) {
  const drafted = await registry.draft(PROPOSE_COMMANDS_TOOL, input);
  if (drafted === undefined) throw new Error("The tool drafts nothing.");
  return drafted;
}

describe("propose_installed_app_commands", { timeout: 30_000 }, () => {
  it("is refused as if there were no such app in every Thread but the app's own chat", async () => {
    const other = await apps.add(
      "the-office",
      { serverId, name: `other-${count}`, mark: "test" },
      ANN,
    );
    const input = proposing({ commands: { restart: RESTART } });

    expect(await refusal(input)).toBeUndefined();
    expect(await refusal(input, "another-thread")).toBe(`There is no Installed app "${id}".`);
    expect(await refusal({ ...input, installedAppId: other.app.id })).toBe(
      `There is no Installed app "${other.app.id}".`,
    );
  });

  it("drafts each command before and after, with its Run as, time limit and file", async () => {
    const drafted = await draft(
      proposing({
        commands: { status: null, restart: RESTART },
        statusFields: { versionFollows: "v", healthyTexts: ["ok"], unhealthyTexts: [] },
      }),
    );

    expect(drafted.subject).toEqual({
      kind: "installed-app",
      id,
      title: `office-${count} on nas, Production`,
    });
    expect(drafted.fields).toEqual([
      {
        label: "Status · Command",
        before: "office status (as the app's account, at most 30 seconds)",
        after: null,
        form: "short",
      },
      {
        label: "Restart · Command, from docs/install.md",
        before: null,
        after: "systemctl restart office (as root, at most 10 minutes)",
        form: "short",
      },
      { label: "Status · Version follows", before: "Version:", after: "v", form: "short" },
      { label: "Status · Healthy when it shows", before: null, after: '"ok"', form: "short" },
    ]);
    expect(JSON.stringify(drafted)).not.toContain("nas.lan");
    expect((await apps.get(id)).app.commands).toEqual({ status: STATUS });
  });

  it("is out of date once a command it changes has changed, and not for another", async () => {
    const input = proposing({ commands: { restart: RESTART } });
    const { fingerprint } = await draft(input);

    await apps.changeCommands(id, { status: null }, undefined, ANN);
    expect((await draft(input)).fingerprint).toBe(fingerprint);

    await apps.changeCommands(id, { restart: STATUS }, undefined, ANN);
    expect((await draft(input)).fingerprint).not.toBe(fingerprint);
  });

  it("sets the commands as the user who applies it, the record naming who proposed them", async () => {
    const input = proposing({ commands: { status: null, restart: RESTART } });

    const answer = await registry.applyFor(PROPOSE_COMMANDS_TOOL, input, APPLIED);

    expect(answer.isError).toBe(false);
    expect((await apps.get(id)).app.commands).toEqual({
      restart: { line: RESTART.line, runAs: "root", timeLimitSeconds: 600 },
    });
    const { rows } = await apps.record(id, "settings", { after: undefined, size: 10 });
    const proposed = rows.filter((entry) => entry.kind === "setting" && entry.proposedBy !== null);
    expect(proposed).toHaveLength(2);
    for (const entry of proposed) {
      expect(entry).toMatchObject({ by: { kind: "user", ...ANN }, proposedBy: "Dwight" });
    }
  });

  it("refuses commands the page would refuse, and a call that changes nothing", async () => {
    const twoLines = { ...RESTART, line: "one\ntwo" };
    expect(await refusal(proposing({ commands: { restart: twoLines } }))).toContain(
      "A command is one line",
    );
    expect(await refusal(proposing({ commands: { restart: { ...RESTART, source: " " } } }))).toBe(
      "Restart: name the file its command came from.",
    );
    expect(
      await refusal(proposing({ commands: { status: { ...STATUS, source: "README.md" } } })),
    ).toBe("Nothing to change: the app has these commands already.");
  });

  it("neither drafts nor applies for an app removed meanwhile", async () => {
    const input = proposing({ commands: { restart: RESTART } });
    await apps.remove(id, ANN);

    await expect(draft(input)).rejects.toThrow(ProposalRefused);
    expect(await registry.applyFor(PROPOSE_COMMANDS_TOOL, input, APPLIED)).toEqual({
      text: `There is no Installed app "${id}".`,
      isError: true,
    });
  });
});
