import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { ServerMentionRegistry } from "../../../conversations/index.js";
import { authorityInEffect, type RoleCards } from "../../../people/index.js";
import { InstalledApps } from "../../application/installed-apps.js";
import { Servers } from "../../application/servers.js";
import type { GuardExchange } from "../../domain/guard-answers.js";
import { ED25519_KEY } from "../../domain/server.fixtures.js";
import type { ServerAnswer } from "../../domain/server.js";
import { installedAppStandIns } from "../../installed-apps.fixtures.js";
import { InstalledAppsModule } from "../../installed-apps.module.js";
import { ServerConnections } from "../../ports/server-connections.js";
import { AppsForAgents } from "../office-tools/apps-for-agents.js";
import { InstalledAppMentions } from "./installed-app-mentions.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const NO_ID = "00000000-0000-4000-8000-000000000000";

const PEOPLE = {
  find: (key: string) =>
    Promise.resolve(
      key === "devops"
        ? { card: { name: "Dwight" }, authority: authorityInEffect("devops", {}) }
        : undefined,
    ),
  hiredPeople: () => Promise.resolve([{ roleKey: "devops", name: "Dwight" }]),
} as unknown as RoleCards;

/** A Server that shows its host key, and stops answering once `down`, saying where it is. */
class HomeServer extends ServerConnections {
  down = false;

  hostKeys(): Promise<ServerAnswer> {
    return Promise.resolve(
      this.down
        ? { kind: "unreachable", reason: "nas.lan port 2222 doesn't answer." }
        : { kind: "answered", hostKeys: [ED25519_KEY] },
    );
  }

  ask(): Promise<GuardExchange> {
    return Promise.reject(new Error("A Mention asks nothing of a Server."));
  }
}

let application: INestApplication;
let database: FreshTestDatabase;
let registry: ServerMentionRegistry;
let servers: Servers;
let serverId: string;
let shownId: string;
let hiddenId: string;
const connections = new HomeServer();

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
    overrides: [{ provide: ServerConnections, useValue: connections }, ...installedAppStandIns()],
  }));
  servers = application.get(Servers);
  const apps = application.get(InstalledApps);
  registry = new ServerMentionRegistry();
  new InstalledAppMentions(registry, servers, apps, new AppsForAgents(apps, PEOPLE)).onModuleInit();
  serverId = (await servers.add({ name: "home-server", address: "nas.lan", port: 2222 }, ANN)).id;
  await servers.confirmHostKey(serverId, ED25519_KEY.fingerprint, ANN);
  const add = async (name: string): Promise<string> =>
    (await apps.add("the-office", { serverId, name, mark: "production" }, ANN)).app.id;
  shownId = await add("office");
  hiddenId = await add("secret-shop");
  await apps.changePermissions(shownId, { status: "allowed", restart: "asked-first" }, ANN);
  await apps.changePermissions(hiddenId, {}, ANN);
});

afterAll(async () => {
  await application.close();
  await database.drop();
});

const appRecord = (installedAppId: string) =>
  registry.recordFor("devops", { kind: "installed-app", installedAppId });
const serverRecord = (id: string) => registry.recordFor("devops", { kind: "server", serverId: id });

function expectNothingHeldBack(text: string | undefined): void {
  expect(text).toBeDefined();
  for (const held of ["nas.lan", "2222", ED25519_KEY.fingerprint, "secret-shop", hiddenId]) {
    expect(text).not.toContain(held);
  }
}

describe("a mentioned Server's and Installed app's record", { timeout: 30_000 }, () => {
  it("gives an app by id, with its Project, Server's name, mark, status and what the person may do", async () => {
    const text = await appRecord(shownId);

    expect(text).toContain(
      `office on home-server (Production), of the Project The Office, id ${shownId}`,
    );
    expect(text).toContain("Status: never read");
    expect(text).toMatch(/You may do: Status: runs.*Restart: /);
    expectNothingHeldBack(text);
  });

  it("gives a Server by id with its state and only the apps Agents may see", async () => {
    const text = await serverRecord(serverId);

    expect(text).toContain(`Server home-server, id ${serverId}: Reachable`);
    expect(text).toContain(`office (Production), of the Project The Office, id ${shownId}`);
    expectNothingHeldBack(text);
  });

  it("says an app with every permission off is one Agents may not see, and nothing more", async () => {
    const text = await appRecord(hiddenId);

    expect(text).toContain("Agents may not see");
    expect(text).not.toContain("home-server");
    expect(text).not.toContain("The Office");
    expectNothingHeldBack(text);
  });

  it("has no record of a Server or an app that isn't there", async () => {
    expect(await serverRecord(NO_ID)).toBeUndefined();
    expect(await appRecord(NO_ID)).toBeUndefined();
  });

  it("tells an unreachable Server's state without why, which names its address", async () => {
    connections.down = true;
    await servers.test(serverId);

    const text = await serverRecord(serverId);

    expect(text).toContain(`Server home-server, id ${serverId}: Unreachable`);
    expectNothingHeldBack(text);
  });
});
