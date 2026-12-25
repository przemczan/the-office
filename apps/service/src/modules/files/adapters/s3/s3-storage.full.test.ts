import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import {
  externalCallsForTests,
  recordingExternalCalls,
} from "../../../../platform/external-calls/external-calls.fixtures.js";
import { failureKind } from "../../ports/files-space-storage.contract.js";
import { S3Storage } from "./s3-storage.js";

const MIB = 1024 * 1024;

/** One request the stub answered: its method, path, query, headers and body's size. */
interface StubRequest {
  readonly method: string;
  readonly path: string;
  readonly query: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly bodyBytes: number;
}

interface StubAnswer {
  readonly statusCode: number;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

/** A provider in memory: answers each request as the test says, keeping what it was sent. */
class StubProvider {
  readonly requests: StubRequest[] = [];

  constructor(private readonly answer: (request: StubRequest) => StubAnswer) {}

  handle(request: {
    method: string;
    path: string;
    query?: Record<string, unknown>;
    headers: Record<string, string>;
    body?: unknown;
  }) {
    const sent: StubRequest = {
      method: request.method,
      path: request.path,
      query: { ...request.query },
      headers: { ...request.headers },
      bodyBytes:
        Buffer.isBuffer(request.body) || request.body instanceof Uint8Array
          ? request.body.length
          : 0,
    };
    this.requests.push(sent);
    const { statusCode, headers = {}, body = "" } = this.answer(sent);
    return Promise.resolve({
      response: {
        statusCode,
        headers,
        body: Readable.from(body === "" ? [] : [Buffer.from(body)]),
      },
    });
  }

  updateHttpClientConfig(): void {}

  httpHandlerConfigs(): Record<string, never> {
    return {};
  }
}

const OK: StubAnswer = { statusCode: 200, headers: { etag: '"etag"' } };
const SLOW_DOWN: StubAnswer = {
  statusCode: 429,
  headers: { "content-type": "application/xml" },
  body: "<Error><Code>SlowDown</Code><Message>Reduce your request rate.</Message></Error>",
};

let opened: S3Storage[] = [];

afterEach(() => {
  for (const storage of opened) storage.destroy();
  opened = [];
});

function storageOn(
  provider: StubProvider,
  firstThrottledDelayMs = 20,
  externalCalls = externalCallsForTests(),
): S3Storage {
  const storage = new S3Storage(
    {
      endpoint: "http://stub.invalid",
      region: "auto",
      bucket: "files",
      forcePathStyle: true,
      accessKeyId: "key",
      secretAccessKey: "secret",
      rootPrefix: "",
    },
    externalCalls,
    { requestHandler: provider, backOff: { firstThrottledDelayMs, throttledRetries: 3 } },
  );
  opened.push(storage);
  return storage;
}

function partOf(bytes: number): Readable {
  return Readable.from([Buffer.alloc(bytes, 1)]);
}

describe("S3Storage on a stub provider", () => {
  it("records a read as ended when its answer begins, before its stream is read", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();
    const provider = new StubProvider(() => ({ statusCode: 200, body: "abc" }));

    const stream = await storageOn(provider, 20, externalCalls).read("a.txt");

    expect(stream.readableEnded).toBe(false);
    expect(recorded).toMatchObject([
      { call: { service: "Files space storage", operation: "read file" }, failed: false },
    ]);
    stream.destroy();
  });

  it("records a file that isn't there as answered, and a server error as one failed call", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();
    const missing = new StubProvider(() => ({ statusCode: 404 }));
    const broken = new StubProvider(() => ({ statusCode: 503 }));

    expect(await failureKind(storageOn(missing, 20, externalCalls).read("a.txt"))).toBe(
      "not-found",
    );
    await failureKind(storageOn(broken, 20, externalCalls).read("a.txt"));

    expect(broken.requests.length).toBeGreaterThan(1);
    expect(recorded.map(({ failed }) => failed)).toEqual([false, true]);
  });

  it("sends a throttled part again after a back-off that doubles, the same bytes each time", async () => {
    let throttled = 2;
    const provider = new StubProvider(() => (throttled-- > 0 ? SLOW_DOWN : OK));
    const storage = storageOn(provider);
    const token = await storage.beginWrite("notes.txt", { size: 5, mode: "if-free", partSize: 5 });

    const started = performance.now();
    await storage.writePart(token, 1, partOf(5));

    expect(provider.requests.map(({ method, bodyBytes }) => [method, bodyBytes])).toEqual([
      ["PUT", 5],
      ["PUT", 5],
      ["PUT", 5],
    ]);
    // 20 ms, then 40 ms.
    expect(performance.now() - started).toBeGreaterThanOrEqual(55);
  });

  it("gives up on a provider still throttling after its last retry", async () => {
    const provider = new StubProvider(() => SLOW_DOWN);
    const storage = storageOn(provider, 1);
    const token = await storage.beginWrite("notes.txt", { size: 5, mode: "if-free", partSize: 5 });

    const failure = await storage.writePart(token, 1, partOf(5)).catch((error: unknown) => error);

    expect(provider.requests).toHaveLength(4);
    expect(failure).toMatchObject({
      kind: "refused-by-the-storage",
      message: expect.stringContaining("Reduce your request rate."),
    });
  });

  it("never sends a client error again", async () => {
    const provider = new StubProvider(() => ({
      statusCode: 403,
      headers: { "content-type": "application/xml" },
      body: "<Error><Code>AccessDenied</Code><Message>Access Denied.</Message></Error>",
    }));
    const storage = storageOn(provider);
    const token = await storage.beginWrite("notes.txt", { size: 5, mode: "if-free", partSize: 5 });

    expect(await failureKind(storage.writePart(token, 1, partOf(5)))).toBe("not-allowed");
    expect(provider.requests).toHaveLength(1);
  });

  it("sends no checksum where none is required, and asks for none on a read", async () => {
    const provider = new StubProvider(({ method, query }): StubAnswer => {
      if (method === "HEAD") return { statusCode: 404 };
      if (method === "POST" && "uploads" in query) {
        return {
          statusCode: 200,
          headers: { "content-type": "application/xml" },
          body: "<InitiateMultipartUploadResult><Bucket>files</Bucket><Key>big.bin</Key><UploadId>upload-1</UploadId></InitiateMultipartUploadResult>",
        };
      }
      if (method === "GET") {
        // A wrong checksum, which a read validating checksums would refuse.
        return {
          statusCode: 200,
          headers: { ...OK.headers, "x-amz-checksum-crc32": "AAAAAA==" },
          body: "abc",
        };
      }
      return OK;
    });
    const storage = storageOn(provider);

    const single = await storage.beginWrite("notes.txt", { size: 5, mode: "if-free", partSize: 5 });
    await storage.writePart(single, 1, partOf(5));
    const multipart = await storage.beginWrite("big.bin", {
      size: 6 * MIB,
      mode: "if-free",
      partSize: 5 * MIB,
    });
    await storage.writePart(multipart, 1, partOf(5 * MIB));
    const read = await storage.read("notes.txt");
    for await (const chunk of read) expect(String(chunk)).toBe("abc");

    const writes = provider.requests.filter(({ method }) => method === "PUT");
    expect(writes.map(({ query }) => "partNumber" in query)).toEqual([false, true]);
    for (const { headers } of provider.requests) {
      const names = Object.keys(headers).map((name) => name.toLowerCase());
      expect(names.filter((name) => name.startsWith("x-amz-checksum-"))).toEqual([]);
      expect(names).not.toContain("x-amz-sdk-checksum-algorithm");
    }
  });
});
