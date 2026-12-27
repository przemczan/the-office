import {
  createServer,
  type IncomingHttpHeaders,
  type RequestListener,
  type Server,
  type ServerResponse,
} from "node:http";
import {
  createServer as createSocketServer,
  type AddressInfo,
  type Server as SocketServer,
} from "node:net";
import { brotliCompressSync, deflateRawSync, deflateSync, gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { placeOf, type WorkstationNetworks } from "../../domain/address-rules.js";
import { SENT_BYTES } from "../../domain/internet-limits.js";
import { ToolCallRefused, type ToolRequest } from "../../domain/tool-call.js";
import type { RequestRules } from "../../ports/internet.js";
import { NodeInternet, type NodeInternetOptions } from "./node-internet.js";

const NETWORKS: WorkstationNetworks = {
  ownAddresses: ["192.168.1.10"],
  ownNetworks: ["172.17.0.0/16"],
  interfaceNetworks: ["192.168.1.0/24"],
};
const RULES: RequestRules = { homeNetwork: false, sites: null, receivedBytes: 1024 * 1024 };
const WITH_HOME: RequestRules = { ...RULES, homeNetwork: true };

/** The names tests use; `127.0.0.1` is where the test's server listens. */
const NAMES: Readonly<Record<string, readonly string[]>> = {
  "site.test": ["127.0.0.1"],
  "other.test": ["127.0.0.1"],
  "home.test": ["192.168.1.20"],
  "partly-home.test": ["127.0.0.1", "192.168.1.20"],
  "own.test": ["192.168.1.10"],
  "partly-own.test": ["127.0.0.1", "172.17.0.2"],
  "office.test": ["127.0.0.1"],
};

interface Received {
  readonly method: string | undefined;
  readonly url: string | undefined;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

const servers: (Server | SocketServer)[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve) => {
          server.close(resolve);
          if ("closeAllConnections" in server) server.closeAllConnections();
        }),
    ),
  );
});

async function portOf(server: Server | SocketServer): Promise<number> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

/** A server answering by path, and what it received. */
async function serverWith(
  answers: Readonly<Record<string, (response: ServerResponse) => void>>,
): Promise<{ port: number; received: Received[] }> {
  const received: Received[] = [];
  const listener: RequestListener = (request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const { method, url, headers } = request;
      received.push({ method, url, headers, body: Buffer.concat(chunks).toString() });
      const answer = answers[url ?? ""];
      if (answer === undefined) response.end("fine");
      else answer(response);
    });
  };
  return { port: await portOf(createServer(listener)), received };
}

const redirectTo =
  (location: string, status = 302) =>
  (response: ServerResponse) =>
    response.writeHead(status, { location }).end("moved");

const encoded = (encoding: string, body: Uint8Array) => (response: ServerResponse) =>
  response
    .writeHead(200, { "content-encoding": encoding, "content-length": body.byteLength })
    .end(body);

/** Judges by the real rules, but for the address the test's own server listens on. */
function internetWith(options: Partial<NodeInternetOptions> = {}) {
  const lookup = vi.fn<(hostname: string) => Promise<readonly string[]>>(async (hostname) => {
    const addresses = NAMES[hostname];
    if (addresses === undefined) throw new Error("ENOTFOUND: inside words");
    return addresses;
  });
  const internet = new NodeInternet({
    publicHostname: "office.test",
    lookup,
    readNetworks: async () => NETWORKS,
    judge: (address, networks) =>
      address === "127.0.0.1" ? "internet" : placeOf(address, networks),
    ...options,
  });
  return { internet, lookup };
}

const asking = (address: string, more: Partial<ToolRequest> = {}): ToolRequest => ({
  address,
  method: "GET",
  headers: [],
  body: null,
  ...more,
});

async function refusalOf(sending: Promise<unknown>): Promise<ToolCallRefused> {
  const outcome = await sending.catch((error: unknown) => error);
  if (!(outcome instanceof ToolCallRefused)) throw new Error(`Not refused: ${String(outcome)}`);
  return outcome;
}

async function codeOf(sending: Promise<unknown>): Promise<string> {
  return (await refusalOf(sending)).code;
}

describe("a tool held to its named sites", () => {
  const HELD: RequestRules = { ...RULES, sites: ["site.test"] };

  it("reaches no other site, which isn't even looked up", async () => {
    const { internet, lookup } = internetWith();
    const refused = [
      "https://other.test/",
      "https://site.test:8443/",
      "http://site.test/",
      "https://nas.lan/",
      "https://nas/",
      "https://127.0.0.1/",
    ];
    for (const address of refused) {
      expect(await codeOf(internet.send(asking(address), HELD))).toBe("site-not-named");
    }
    expect((await refusalOf(internet.send(asking("https://other.test/"), HELD))).message).toBe(
      "This tool didn't name other.test among its sites.",
    );
    expect(lookup).not.toHaveBeenCalled();
    // A named one goes on, here to a server that isn't there.
    expect(await codeOf(internet.send(asking("https://SITE.test./"), HELD))).toBe("no-answer");
    expect(await codeOf(internet.send(asking("https://192.168.1.20/"), HELD))).toBe("not-allowed");
  });

  it("isn't redirected to a site it didn't name, and nothing is sent there", async () => {
    const { port, received } = await serverWith({
      "/": redirectTo("https://other.test/stolen?words"),
    });
    const { internet, lookup } = internetWith({
      lookup: async () => ["127.0.0.1"],
      judge: () => "home-network",
    });
    const refusal = await refusalOf(
      internet.send(asking(`http://nas.lan:${port}/`), { ...HELD, homeNetwork: true }),
    );
    expect(refusal).toMatchObject({ code: "site-not-named", site: "other.test" });
    expect(received).toHaveLength(1);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("reaches what is written as a device at home only when it is one", async () => {
    const { internet } = internetWith({
      lookup: async () => ["127.0.0.1"],
      judge: () => "internet",
    });
    const home = { ...HELD, homeNetwork: true };
    expect(await codeOf(internet.send(asking("https://secret.internal/"), home))).toBe(
      "site-not-named",
    );
  });

  it("connects to a device's addresses at home alone, whatever else its name has", async () => {
    const { port, received } = await serverWith({});
    const sendWith = (atHome: string) =>
      internetWith({
        lookup: async () => ["127.0.0.1", "192.0.2.7"],
        judge: (address) => (address === atHome ? "home-network" : "internet"),
        requestMilliseconds: 300,
      }).internet.send(asking(`http://nas.lan:${port}/`), { ...HELD, homeNetwork: true });

    await refusalOf(sendWith("192.0.2.7"));
    expect(received).toEqual([]);
    await sendWith("127.0.0.1");
    expect(received).toHaveLength(1);
  });
});

describe("a request", () => {
  it("sends the method, headers and body, and answers the status, headers and body", async () => {
    const { port, received } = await serverWith({
      "/a?b=c": (response) =>
        response
          .writeHead(201, [
            ["X-Kind", "one"],
            ["Set-Cookie", "a=1"],
            ["Set-Cookie", "b=2"],
          ])
          .end("made"),
    });
    const { internet } = internetWith();
    const answer = await internet.send(
      asking(`http://site.test:${port}/a?b=c#part`, {
        method: "post",
        headers: [
          ["X-Tool", "yes"],
          ["Accept", "text/a"],
          ["accept", "text/b"],
        ],
        body: new TextEncoder().encode("hello"),
      }),
      RULES,
    );
    expect(answer.status).toBe(201);
    expect(answer.address).toBe(`http://site.test:${port}/a?b=c`);
    expect(Buffer.from(answer.body).toString()).toBe("made");
    expect(answer.headers).toContainEqual(["x-kind", "one"]);
    expect(answer.headers.filter(([name]) => name === "set-cookie")).toHaveLength(2);
    expect(received).toMatchObject([
      {
        method: "POST",
        body: "hello",
        headers: {
          host: `site.test:${port}`,
          "x-tool": "yes",
          accept: "text/a, text/b",
          "content-length": "5",
          "accept-encoding": "gzip, deflate, br",
        },
      },
    ]);
  });

  it("carries nothing but what the tool gave and what the connection needs", async () => {
    const { port, received } = await serverWith({});
    await internetWith().internet.send(
      asking(`http://site.test:${port}/`, {
        headers: [
          ["Host", "office.test"],
          ["Proxy-Authorization", "Basic x"],
          ["Proxy-Connection", "keep-alive"],
          ["Connection", "Upgrade"],
          ["Upgrade", "websocket"],
          ["Transfer-Encoding", "chunked"],
          ["Content-Length", "99"],
          ["Expect", "100-continue"],
          ["TE", "trailers"],
          ["Accept-Encoding", "zstd"],
        ],
      }),
      RULES,
    );
    expect(received[0]?.headers).toEqual({
      host: `site.test:${port}`,
      connection: "close",
      "accept-encoding": "gzip, deflate, br",
      "user-agent": "Mozilla/5.0 (compatible; ShelfTool)",
    });
  });

  it.each([
    ["an address that is none", asking("nothing")],
    ["another scheme", asking("file:///etc/passwd")],
    ["a password in the address", asking("http://me:secret@site.test/")],
    ["a user name in the address", asking("http://me@site.test/")],
    ["a method with a space", asking("http://site.test/", { method: "GET /" })],
    ["CONNECT", asking("http://site.test/", { method: "connect" })],
    ["TRACE", asking("http://site.test/", { method: "TRACE" })],
    ["a header name", asking("http://site.test/", { headers: [["a b", "c"]] })],
    ["a header value", asking("http://site.test/", { headers: [["a", "b\r\nc: d"]] })],
  ])("is a wrong call with %s", async (_what, request) => {
    const { internet, lookup } = internetWith();
    expect(await codeOf(internet.send(request, WITH_HOME))).toBe("wrong-call");
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("the addresses it refuses", () => {
  it.each([
    "http://127.0.0.2/",
    "http://2130706434/",
    "http://0x7f.2/",
    "http://0/",
    "http://[::1]/",
    "http://[::]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[64:ff9b::7f00:1]/",
    "http://[2002:7f00:1::]/",
    "http://169.254.169.254/latest/meta-data",
    "http://192.168.1.10:4390/",
    "http://172.17.0.2/",
    "http://localhost/",
    "http://LOCALHOST./",
    "http://a.localhost/",
    "https://Office.Test./",
    "http://office.test:81/",
    "http://own.test/",
    "http://partly-own.test/",
  ])("refuses %s, with the home network allowed too", async (address) => {
    const refusal = await refusalOf(internetWith().internet.send(asking(address), WITH_HOME));
    expect(refusal.code).toBe("address-refused");
    expect(refusal.message).toBe("A tool can't reach The Office or its workstation.");
  });

  it("refuses when the workstation's own addresses can't be read", async () => {
    const failing = internetWith({ readNetworks: () => Promise.reject(new Error("EACCES /proc")) });
    const unusable = internetWith({
      readNetworks: async () => ({ ...NETWORKS, ownNetworks: ["what"] }),
      judge: placeOf,
    });
    for (const { internet } of [failing, unusable]) {
      const refusal = await refusalOf(internet.send(asking("http://site.test/"), RULES));
      expect(refusal.code).toBe("address-refused");
      expect(refusal.message).not.toContain("proc");
    }
  });

  it("refuses this workstation by its own networks and lookup", async () => {
    const internet = new NodeInternet({ publicHostname: undefined });
    expect(await codeOf(internet.send(asking("http://127.0.0.1/"), WITH_HOME))).toBe(
      "address-refused",
    );
  });
});

describe("the home network", () => {
  it.each(["http://192.168.1.20/", "http://home.test/", "http://partly-home.test/"])(
    "needs the access for %s",
    async (address) => {
      const refusal = await refusalOf(internetWith().internet.send(asking(address), RULES));
      expect(refusal.code).toBe("not-allowed");
      expect(refusal.message).toBe("This tool may not reach your home network.");
    },
  );

  it("is reached with the access", async () => {
    const { port } = await serverWith({});
    const { internet } = internetWith({ judge: () => "home-network" });
    const answer = await internet.send(asking(`http://site.test:${port}/`), WITH_HOME);
    expect(answer.status).toBe(200);
  });
});

describe("the name's lookup", () => {
  it("is made once, and the address checked is the one connected to", async () => {
    const { port } = await serverWith({});
    const answers = [["127.0.0.1"], ["192.168.1.10"]];
    const lookup = vi.fn<() => Promise<string[]>>(async () => answers.shift() ?? []);
    const { internet } = internetWith({ lookup });
    const answer = await internet.send(asking(`http://changing.test:${port}/`), RULES);
    expect(answer.status).toBe(200);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("tries the name's other addresses when one doesn't answer", async () => {
    const { port } = await serverWith({});
    const { internet } = internetWith({
      lookup: async () => ["127.0.0.3", "127.0.0.1"],
      judge: () => "internet",
    });
    expect((await internet.send(asking(`http://two.test:${port}/`), RULES)).status).toBe(200);
  });

  it("says a name that isn't found didn't answer, and nothing of why", async () => {
    const refusal = await refusalOf(
      internetWith().internet.send(asking("http://missing.test/"), RULES),
    );
    expect(refusal.code).toBe("no-answer");
    expect(refusal.message).toBe("missing.test didn't answer.");
  });
});

describe("a redirect", () => {
  it.each([
    ["http://169.254.169.254/", "address-refused"],
    ["http://own.test/", "address-refused"],
    ["http://office.test/", "address-refused"],
    ["http://[::ffff:c0a8:10a]/", "address-refused"],
    ["http://home.test/", "not-allowed"],
    ["file:///etc/passwd", "no-answer"],
    ["http://me:secret@other.test/", "no-answer"],
    ["http://[", "no-answer"],
  ])("to %s is refused with %s", async (location, code) => {
    const { port } = await serverWith({ "/": redirectTo(location) });
    const sending = internetWith().internet.send(asking(`http://site.test:${port}/`), RULES);
    expect(await codeOf(sending)).toBe(code);
  });

  const signedIn: ToolRequest["headers"] = [
    ["Authorization", "Bearer x"],
    ["Cookie", "a=b"],
    ["X-Kept", "yes"],
    ["Content-Type", "text/plain"],
  ];

  it("to another site drops the sign-in, and to the same one keeps it", async () => {
    const { port, received } = await serverWith({ "/": redirectTo("/next") });
    const other = await serverWith({});
    const { port: startPort } = await serverWith({
      "/": redirectTo(`http://site.test:${other.port}/`),
    });
    const { internet } = internetWith();
    const answer = await internet.send(
      asking(`http://site.test:${port}/`, { headers: signedIn }),
      RULES,
    );
    expect(answer.address).toBe(`http://site.test:${port}/next`);
    expect(received[1]?.headers).toMatchObject({ authorization: "Bearer x", cookie: "a=b" });

    await internet.send(asking(`http://site.test:${startPort}/`, { headers: signedIn }), RULES);
    expect(other.received[0]?.headers).toMatchObject({ "x-kept": "yes" });
    expect(other.received[0]?.headers).not.toHaveProperty("authorization");
    expect(other.received[0]?.headers).not.toHaveProperty("cookie");
  });

  it.each([
    [301, "POST", "GET"],
    [302, "POST", "GET"],
    [303, "PUT", "GET"],
    [303, "HEAD", "HEAD"],
    [302, "PUT", "PUT"],
    [307, "POST", "POST"],
    [308, "POST", "POST"],
  ])("with %i turns %s into %s", async (status, method, next) => {
    const { port, received } = await serverWith({ "/": redirectTo("/next", status) });
    const body = method === "HEAD" ? null : new TextEncoder().encode("hello");
    await internetWith().internet.send(
      asking(`http://site.test:${port}/`, { method, headers: signedIn, body }),
      RULES,
    );
    const isKept = method === next && method !== "HEAD";
    expect(received[1]).toMatchObject({ method: next, body: isKept ? "hello" : "" });
    expect(received[1]?.headers["content-type"]).toBe(next === "GET" ? undefined : "text/plain");
  });

  it("is followed 5 times and no more", async () => {
    const { port, received } = await serverWith({
      "/5": redirectTo("/4"),
      "/4": redirectTo("/3"),
      "/3": redirectTo("/2"),
      "/2": redirectTo("/1"),
      "/1": redirectTo("/0"),
      "/round": redirectTo("/round"),
    });
    const { internet } = internetWith();
    expect((await internet.send(asking(`http://site.test:${port}/5`), RULES)).status).toBe(200);
    received.length = 0;
    expect(await codeOf(internet.send(asking(`http://site.test:${port}/round`), RULES))).toBe(
      "no-answer",
    );
    expect(received).toHaveLength(6);
  });
});

describe("the answer's body", () => {
  it.each([
    ["gzip", gzipSync("words")],
    ["deflate", deflateSync("words")],
    ["deflate", deflateRawSync("words")],
    ["br", brotliCompressSync("words")],
    ["br, gzip", gzipSync(brotliCompressSync("words"))],
  ])("is decompressed from %s", async (encoding, body) => {
    const { port } = await serverWith({ "/": encoded(encoding, body) });
    const answer = await internetWith().internet.send(asking(`http://site.test:${port}/`), RULES);
    expect(Buffer.from(answer.body).toString()).toBe("words");
    expect(answer.headers.map(([name]) => name)).not.toContain("content-encoding");
    expect(answer.headers.map(([name]) => name)).not.toContain("content-length");
  });

  it.each([
    ["gzip", Buffer.from("not compressed")],
    ["gzip", gzipSync("words").subarray(0, 12)],
    ["zstd", Buffer.from("words")],
    ["gzip, gzip, gzip, gzip", gzipSync("words")],
  ])("is no answer when %s can't be undone", async (encoding, body) => {
    const { port } = await serverWith({ "/": encoded(encoding, body) });
    const sending = internetWith().internet.send(asking(`http://site.test:${port}/`), RULES);
    expect(await codeOf(sending)).toBe("no-answer");
  });

  it("may be empty, whatever encoding is named", async () => {
    const { port } = await serverWith({
      "/": encoded("gzip", new Uint8Array()),
      "/none": (response) => response.writeHead(204).end(),
    });
    const { internet } = internetWith();
    for (const request of [
      asking(`http://site.test:${port}/`),
      asking(`http://site.test:${port}/`, { method: "HEAD" }),
      asking(`http://site.test:${port}/none`),
    ]) {
      expect((await internet.send(request, RULES)).body.byteLength).toBe(0);
    }
  });

  it("is at most as large as the rules say", async () => {
    const { port } = await serverWith({
      "/": (response) => response.end(Buffer.alloc(1000)),
      "/more": (response) => response.end(Buffer.alloc(1001)),
    });
    const { internet } = internetWith();
    const rules = { ...RULES, receivedBytes: 1000 };
    const answer = await internet.send(asking(`http://site.test:${port}/`), rules);
    expect(answer.body.byteLength).toBe(1000);
    expect(await codeOf(internet.send(asking(`http://site.test:${port}/more`), rules))).toBe(
      "limit",
    );
  });

  it("is stopped when a small one decompresses to a large one", async () => {
    const bomb = gzipSync(Buffer.alloc(50 * 1024 * 1024));
    const { port } = await serverWith({
      "/": encoded("gzip", bomb),
      "/twice": encoded("gzip, gzip", gzipSync(bomb)),
    });
    const { internet } = internetWith();
    for (const path of ["", "twice"]) {
      const refusal = await refusalOf(
        internet.send(asking(`http://site.test:${port}/${path}`), RULES),
      );
      expect(refusal.code).toBe("limit");
      expect(refusal.message).toBe("The answer is larger than the 1 MB it may be.");
    }
  });
});

describe("the request's limits", () => {
  it("sends at most 5 MB", async () => {
    const { internet, lookup } = internetWith();
    const request = asking("http://site.test/", {
      method: "POST",
      body: new Uint8Array(SENT_BYTES),
    });
    expect(await codeOf(internet.send(request, RULES))).toBe("limit");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("ends in its time, whatever it waits for", async () => {
    const { port } = await serverWith({
      "/silent": () => undefined,
      "/half": (response) => {
        response.writeHead(200).write("half");
      },
      "/round": (response) => {
        setTimeout(() => redirectTo("/round")(response), 30);
      },
    });
    const { internet } = internetWith({ requestMilliseconds: 100 });
    const slowLookup = internetWith({
      requestMilliseconds: 100,
      lookup: () => new Promise(() => undefined),
    });
    const refusals = await Promise.all([
      refusalOf(slowLookup.internet.send(asking("http://site.test/"), RULES)),
      ...["silent", "half", "round"].map((path) =>
        refusalOf(internet.send(asking(`http://site.test:${port}/${path}`), RULES)),
      ),
    ]);
    expect(refusals.map(({ code }) => code)).toEqual(["limit", "limit", "limit", "limit"]);
    expect(refusals[0]?.message).toBe("The request took longer than 0.1 seconds.");
  });
});

describe("a server that gives no usable answer", () => {
  it.each([
    ["closes at once", ""],
    ["speaks something else", "hello\r\n\r\n"],
    ["cuts its answer short", "HTTP/1.1 200 OK\r\nContent-Length: 50\r\n\r\nshort"],
    ["cuts its answer before the body", "HTTP/1.1 200 OK\r\nContent-Length: 50\r\n\r\n"],
    [
      "changes to another protocol",
      "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: other\r\n\r\n",
    ],
  ])("is no answer when it %s", async (_what, words) => {
    const port = await portOf(
      createSocketServer((socket) => {
        socket.on("error", () => undefined);
        socket.once("data", () => socket.end(words));
      }),
    );
    const refusal = await refusalOf(
      internetWith().internet.send(asking(`http://site.test:${port}/`), RULES),
    );
    expect(refusal.code).toBe("no-answer");
    expect(refusal.message).toBe("site.test didn't answer.");
  });

  it("is no answer when nothing listens, or it speaks no TLS", async () => {
    const { port } = await serverWith({});
    const { internet } = internetWith();
    expect(await codeOf(internet.send(asking(`https://site.test:${port}/`), RULES))).toBe(
      "no-answer",
    );
    expect(await codeOf(internet.send(asking("http://site.test:1/"), RULES))).toBe("no-answer");
  });

  it("passes over what a server says before its answer", async () => {
    const port = await portOf(
      createSocketServer((socket) => {
        socket.once("data", () =>
          socket.end(
            "HTTP/1.1 103 Early Hints\r\nLink: </a>\r\n\r\nHTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok",
          ),
        );
      }),
    );
    const answer = await internetWith().internet.send(asking(`http://site.test:${port}/`), RULES);
    expect(answer.status).toBe(200);
  });
});
