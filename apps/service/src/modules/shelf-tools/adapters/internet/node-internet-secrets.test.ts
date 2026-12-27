import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { AddressPlace } from "../../domain/address-rules.js";
import type { ToolRequest } from "../../domain/tool-call.js";
import type { RequestSecret } from "../../domain/tool-secret.js";
import { NodeInternet } from "./node-internet.js";

const VALUE = "s3cr3t/Value+9 ok";

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

interface Answer {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
}

/** A device at 127.0.0.1, and the headers it was sent by path. */
async function deviceAnswering(answers: Readonly<Record<string, Answer>>) {
  const received = new Map<string, IncomingHttpHeaders>();
  const server = createServer(({ url = "", headers }, response) => {
    received.set(url, headers);
    const { status = 200, headers: answered = {}, body = "" } = answers[url] ?? {};
    response.writeHead(status, answered).end(body);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { site, received };
}

function send(
  address: string,
  secret: RequestSecret | undefined,
  {
    place = "home-network",
    headers = [] as ToolRequest["headers"],
    secretsSet = [] as readonly RequestSecret[],
  } = {},
) {
  const internet = new NodeInternet({
    publicHostname: undefined,
    readNetworks: async () => ({ ownAddresses: [], ownNetworks: [], interfaceNetworks: [] }),
    judge: () => place as AddressPlace,
  });
  return internet.send(
    { address, method: "GET", headers, body: null },
    { homeNetwork: true, sites: null, receivedBytes: 1024 * 1024, secret, secretsSet },
  );
}

const secretFor = (site: string): RequestSecret => ({
  name: "Meter key",
  site,
  header: "X-Key",
  before: "Key ",
  value: VALUE,
});

describe("a secret in a tool's request", () => {
  it("goes to its site in its header, over one the tool gives", async () => {
    const { site, received } = await deviceAnswering({});
    await send(`${site}/a`, secretFor(site), { headers: [["x-key", "the tool's"]] });
    expect(received.get("/a")?.["x-key"]).toBe(`Key ${VALUE}`);
  });

  it("is refused for another site, before anything is sent", async () => {
    const [one, other] = [await deviceAnswering({}), await deviceAnswering({})];
    await expect(send(other.site, secretFor(one.site))).rejects.toMatchObject({
      code: "secret-not-for-site",
    });
    await expect(
      send("https://api.example.com.evil.test", secretFor("api.example.com")),
    ).rejects.toMatchObject({ code: "secret-not-for-site" });
    await expect(
      send("http://api.example.com", secretFor("api.example.com")),
    ).rejects.toMatchObject({ code: "secret-not-for-site" });
    expect(other.received.size).toBe(0);
  });

  it("is refused for a device whose address isn't at home", async () => {
    const { site, received } = await deviceAnswering({});
    await expect(send(site, secretFor(site), { place: "internet" })).rejects.toMatchObject({
      code: "secret-not-for-site",
    });
    expect(received.size).toBe(0);
  });

  it("goes to the device's address at home, never to another of its name", async () => {
    const { site, received } = await deviceAnswering({});
    const address = site.replace("127.0.0.1", "meter.lan");
    const sendWith = (atHome: string) =>
      new NodeInternet({
        publicHostname: undefined,
        lookup: async () => ["127.0.0.1", "192.0.2.7"],
        readNetworks: async () => ({ ownAddresses: [], ownNetworks: [], interfaceNetworks: [] }),
        judge: (each) => (each === atHome ? "home-network" : "internet"),
        requestMilliseconds: 300,
      }).send(
        { address: `${address}/${atHome}`, method: "GET", headers: [], body: null },
        { homeNetwork: true, sites: null, receivedBytes: 1024, secret: secretFor(address) },
      );
    await expect(sendWith("192.0.2.7")).rejects.toThrow(/took longer than|didn't answer/);
    expect(received.size).toBe(0);
    await sendWith("127.0.0.1");
    expect(received.get("/127.0.0.1")?.["x-key"]).toBe(`Key ${VALUE}`);
  });

  it("stays on a redirect within its site", async () => {
    const { site, received } = await deviceAnswering({
      "/a": { status: 302, headers: { location: "/b" } },
    });
    await send(`${site}/a`, secretFor(site));
    expect(received.get("/b")?.["x-key"]).toBe(`Key ${VALUE}`);
  });

  it("is dropped on a redirect elsewhere, also when that one leads back", async () => {
    const back: Record<string, Answer> = {};
    const elsewhere = await deviceAnswering(back);
    const { site, received } = await deviceAnswering({
      "/a": { status: 307, headers: { location: `${elsewhere.site}/there` } },
    });
    back["/there"] = { status: 307, headers: { location: `${site}/back` } };
    await send(`${site}/a`, secretFor(site));
    expect(elsewhere.received.get("/there")).not.toHaveProperty("x-key");
    expect(received.get("/back")).not.toHaveProperty("x-key");
  });

  it("is hidden in the answer's body, headers and address", async () => {
    const inUrl = `/echo?key=${encodeURIComponent(VALUE)}`;
    const { site } = await deviceAnswering({
      "/a": { status: 302, headers: { location: inUrl } },
      [inUrl]: {
        headers: { "x-echo": `Key ${VALUE}`, "content-length": String(VALUE.length + 2) },
        body: `<${VALUE}>`,
      },
    });
    const answer = await send(`${site}/a`, secretFor(site));
    expect(Buffer.from(answer.body).toString()).toBe("<[secret Meter key]>");
    expect(answer.address).toBe(`${site}/echo?key=[secret Meter key]`);
    expect(answer.headers).toContainEqual(["x-echo", "Key [secret Meter key]"]);
    expect(answer.headers.map(([name]) => name)).not.toContain("content-length");
  });

  it("leaves headers any Response takes, whatever the secret's name", async () => {
    const { site } = await deviceAnswering({
      "/a": { headers: { "x-echo": "s3cret", "x-s3cret": "1" } },
    });
    const { headers } = await send(`${site}/a`, {
      ...secretFor(site),
      name: "Hasło",
      value: "s3cret",
    });
    const taken = new Response(null, { headers: headers.map(([name, value]) => [name, value]) });
    expect(Buffer.from(taken.headers.get("x-echo") ?? "", "latin1").toString()).toBe(
      "[secret Hasło]",
    );
    expect(headers.map(([name]) => name).join()).not.toContain("s3cret");
  });

  it("is hidden in an answer of its site to a request without it, also after a redirect", async () => {
    const { site } = await deviceAnswering({ "/log": { body: VALUE } });
    const elsewhere = await deviceAnswering({
      "/there": { status: 302, headers: { location: `${site}/log` } },
      "/same": { body: VALUE },
    });
    const secretsSet = [secretFor(site)];
    const bodyOf = async (address: string): Promise<string> =>
      Buffer.from((await send(address, undefined, { secretsSet })).body).toString();
    expect(await bodyOf(`${site}/log`)).toBe("[secret Meter key]");
    expect(await bodyOf(`${elsewhere.site}/there`)).toBe("[secret Meter key]");
    // Another site never had it, and there a short secret would hide what only looks the same.
    expect(await bodyOf(`${elsewhere.site}/same`)).toBe(VALUE);
  });
});
