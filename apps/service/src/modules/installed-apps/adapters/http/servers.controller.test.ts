import type { INestApplication } from "@nestjs/common";
import { serverListSchema, serverSchema, type Server } from "@the-office/contracts";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { OfficeTestInstanceModule } from "../../../../platform/test-instance/office-test-instance.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import { ANOTHER_ED25519_KEY, ED25519_KEY } from "../../domain/server.fixtures.js";
import type { GuardExchange } from "../../domain/guard-answers.js";
import type { ServerAnswer, ServerPlace } from "../../domain/server.js";
import { InstalledAppsModule } from "../../installed-apps.module.js";
import { ServerConnections } from "../../ports/server-connections.js";
import { installedAppStandIns } from "../../installed-apps.fixtures.js";
import { servers } from "../postgres/installed-apps.schema.js";

class AnsweringConnections extends ServerConnections {
  answer: ServerAnswer = { kind: "answered", hostKeys: [ED25519_KEY] };
  readonly asked: ServerPlace[] = [];

  hostKeys(place: ServerPlace): Promise<ServerAnswer> {
    this.asked.push(place);
    return Promise.resolve(this.answer);
  }

  ask(): Promise<GuardExchange> {
    throw new Error("The Servers' routes sign in to no Server.");
  }
}

const HOME = { name: "home-server", address: "home-server.lan", port: 22 };

let app: INestApplication;
let database: FreshTestDatabase;
let url: string;
let connections: AnsweringConnections;

async function start(testInstance: boolean): Promise<void> {
  connections = new AnsweringConnections();
  database = await freshTestDatabase();
  const started = await startTestApplication({
    database: { url: database.url },
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeTestInstanceModule.forRoot(testInstance),
      InstalledAppsModule.register({ imports: [] }),
    ],
    overrides: [{ provide: ServerConnections, useValue: connections }, ...installedAppStandIns()],
  });
  app = started.app;
  url = `${started.url}/api/servers`;
}

async function stop(): Promise<void> {
  await app.close();
  await database.drop();
}

function send(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${url}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

async function serverIn(response: Promise<Response>): Promise<Server> {
  return serverSchema.parse(await (await response).json());
}

async function list(): Promise<Server[]> {
  return serverListSchema.parse(await (await fetch(url)).json());
}

describe("the Servers' routes", { timeout: 30_000 }, () => {
  beforeEach(() => start(false));
  afterEach(stop);

  it("adds a Server, trusts its host key once confirmed, and removes it", async () => {
    const added = await serverIn(
      send("POST", "", { name: " home-server ", address: HOME.address }),
    );

    expect(added).toMatchObject({
      ...HOME,
      state: "host-key-not-confirmed",
      confirmedHostKey: null,
      hostKeyToConfirm: {
        algorithm: "ED25519",
        fingerprint: ED25519_KEY.fingerprint,
        fingerprintCommand: "ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub",
      },
    });

    const confirmed = await serverIn(
      send("POST", `/${added.id}/host-key-confirmation`, { fingerprint: ED25519_KEY.fingerprint }),
    );
    expect(confirmed).toMatchObject({
      state: "reachable",
      confirmedHostKey: { fingerprint: ED25519_KEY.fingerprint },
      hostKeyToConfirm: null,
    });
    expect(await list()).toEqual([confirmed]);

    expect((await send("DELETE", `/${added.id}`)).status).toBe(204);
    expect(await list()).toEqual([]);
    expect((await send("DELETE", `/${added.id}`)).status).toBe(404);
  });

  it("shows a changed host key beside the confirmed one, and why a Server is Unreachable", async () => {
    const { id } = await serverIn(send("POST", "", HOME));
    await send("POST", `/${id}/host-key-confirmation`, { fingerprint: ED25519_KEY.fingerprint });

    connections.answer = { kind: "answered", hostKeys: [ANOTHER_ED25519_KEY] };
    expect(await serverIn(send("POST", `/${id}/connection-test`))).toMatchObject({
      state: "host-key-changed",
      confirmedHostKey: { fingerprint: ED25519_KEY.fingerprint },
      hostKeyToConfirm: { fingerprint: ANOTHER_ED25519_KEY.fingerprint },
    });
    const stale = await send("POST", `/${id}/host-key-confirmation`, {
      fingerprint: ED25519_KEY.fingerprint,
    });
    expect(stale.status).toBe(422);

    connections.answer = { kind: "unreachable", reason: "Nothing answers on port 22." };
    expect(await serverIn(send("POST", `/${id}/connection-test`))).toMatchObject({
      state: "unreachable",
      unreachableReason: "Nothing answers on port 22.",
    });
  });

  it("refuses a name another Server has, whatever its case, and an address ssh reads as an option", async () => {
    await send("POST", "", HOME);
    const other = await serverIn(send("POST", "", { ...HOME, name: "vps" }));
    connections.asked.length = 0;

    const taken = await send("POST", "", { ...HOME, name: "Home-Server" });
    expect(taken.status).toBe(422);
    expect(await taken.json()).toMatchObject({
      reasons: ["There is a Server named Home-Server already."],
    });
    expect((await send("PUT", `/${other.id}`, HOME)).status).toBe(422);
    expect(
      (await send("POST", "", { ...HOME, name: "x", address: "-oProxyCommand=x" })).status,
    ).toBe(400);
    expect(connections.asked).toEqual([]);
  });

  it("keeps one of two Servers added at once with one name", async () => {
    const statuses = await Promise.all(
      [HOME, HOME].map(async (given) => (await send("POST", "", given)).status),
    );

    expect(statuses.toSorted()).toEqual([201, 422]);
  });

  it("asks to confirm the host key again at a new address", async () => {
    const { id } = await serverIn(send("POST", "", HOME));
    await send("POST", `/${id}/host-key-confirmation`, { fingerprint: ED25519_KEY.fingerprint });

    const moved = await serverIn(send("PUT", `/${id}`, { ...HOME, address: "192.168.1.20" }));

    expect(moved).toMatchObject({ address: "192.168.1.20", state: "host-key-not-confirmed" });
  });

  it("tests again only the Servers whose last test is older than 5 minutes", async () => {
    const old = await serverIn(send("POST", "", HOME));
    await send("POST", "", { name: "vps", address: "vps.example.net", port: 2222 });
    await app
      .get<Database>(DATABASE)
      .update(servers)
      .set({ testedAt: new Date(Date.now() - 6 * 60_000) })
      .where(eq(servers.id, old.id));
    connections.asked.length = 0;

    const response = await send("POST", "/connection-tests");

    expect(serverListSchema.parse(await response.json())).toHaveLength(2);
    expect(connections.asked).toEqual([{ address: HOME.address, port: 22 }]);
  });
});

describe("in a test instance of The Office", { timeout: 30_000 }, () => {
  beforeEach(() => start(true));
  afterEach(stop);

  it("connects to no Server, and says so", async () => {
    const added = await serverIn(send("POST", "", HOME));

    expect(added.unreachableReason).toBe(
      "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't connect to Servers.",
    );
    expect(connections.asked).toEqual([]);
  });
});
