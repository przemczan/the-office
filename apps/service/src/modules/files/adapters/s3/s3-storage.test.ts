import { randomBytes } from "node:crypto";
import { Agent } from "node:http";
import { Readable } from "node:stream";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { externalCallsForTests } from "../../../../platform/external-calls/external-calls.fixtures.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { describeStoragePort, failureKind } from "../../ports/files-space-storage.contract.js";
import type {
  FilesSpaceStorage,
  TransferProgress,
  WriteMode,
  WriteToken,
} from "../../ports/files-space-storage.js";
import { S3Storage, type S3StorageOptions, type S3Transport } from "./s3-storage.js";
import {
  RecordingHandler,
  requiredS3Connection,
  S3_TESTS_SKIPPED,
  testS3Connection,
  TestBucket,
  type SentRequest,
} from "./s3-storage.fixtures.js";

const MIB = 1024 * 1024;
/** S3's smallest part but the last. */
const PART = 5 * MIB;

const connection = testS3Connection();

describe.skipIf(connection === undefined)(
  `S3Storage on the test provider${connection === undefined ? ` (${S3_TESTS_SKIPPED})` : ""}`,
  () => {
    let bucket: TestBucket;
    let opened: S3Storage[] = [];

    beforeAll(async () => {
      bucket = await TestBucket.make(requiredS3Connection());
    });

    afterEach(() => {
      for (const storage of opened) storage.destroy();
      opened = [];
    });

    afterAll(async () => {
      // Not made when the provider couldn't be reached, which beforeAll's failure already says.
      await (bucket as TestBucket | undefined)?.remove();
    });

    describeStoragePort("an S3-compatible provider", (options) => bucket.storage(options), {
      partSize: PART,
    });

    function open(transport?: S3Transport, options: Partial<S3StorageOptions> = {}) {
      const settings = { ...bucket.options(), ...options };
      const storage = new S3Storage(settings, externalCallsForTests(), transport);
      opened.push(storage);
      return { storage, prefix: `${settings.rootPrefix}/` };
    }

    it("lists a root prefix with nothing under it as empty, and a bucket that isn't there in plain words", async () => {
      const { storage: empty } = open(undefined, {
        rootPrefix: `${bucket.options().rootPrefix}/none`,
      });
      expect(await empty.list("")).toEqual({ entries: [], cursor: null });

      const settings = bucket.options();
      const missing = `${settings.bucket}-missing`;
      const { storage } = open(undefined, { bucket: missing });
      const failure = await storage.list("").catch((error: unknown) => error);

      expect(failure).toEqual(
        new StorageFailure(
          "unreachable",
          `The bucket ${missing} doesn't exist at ${settings.endpoint ?? `AWS S3 in ${settings.region}`}. Create it there first.`,
        ),
      );
    });

    it("writes in equal 5 MiB parts and a short last one, refusing a part of another size", async () => {
      const { storage, prefix } = open();
      const whole = randomBytes(2 * PART + 1000);
      const token = await storage.beginWrite("big.bin", {
        size: whole.length,
        mode: "if-free",
        partSize: PART,
      });

      expect(
        await failureKind(storage.writePart(token, 2, bytesOf(whole.subarray(0, PART - 1)))),
      ).toBe("refused-by-the-storage");
      expect(await failureKind(storage.writePart(token, 3, bytesOf(whole.subarray(0, PART))))).toBe(
        "refused-by-the-storage",
      );
      for (const partNumber of [1, 2, 3]) {
        const part = whole.subarray((partNumber - 1) * PART, partNumber * PART);
        await storage.writePart(token, partNumber, bytesOf(part));
      }
      await storage.completeWrite(token);

      expect(Buffer.compare(await bytesRead(storage, "big.bin"), whole)).toBe(0);
      expect(await bucket.openUploads(prefix)).toEqual([]);
      expect(
        await failureKind(
          storage.beginWrite("small-parts.bin", { size: 3 * MIB, mode: "if-free", partSize: MIB }),
        ),
      ).toBe("refused-by-the-storage");
    });

    for (const [kind, size] of [
      ["in one part", 1000],
      ["in parts", PART + 1000],
    ] as const) {
      it(`sends If-None-Match: * on an if-free write ${kind}, so of two racing writers one fails as already there`, async () => {
        const handler = new RecordingHandler();
        const { storage } = open({ requestHandler: handler });
        const contents = [randomBytes(size), randomBytes(size)];
        const tokens = await Promise.all(
          contents.map(async (content) => {
            const token = await storage.beginWrite("race.bin", {
              size,
              mode: "if-free",
              partSize: PART,
            });
            await writeParts(storage, token, content);
            return token;
          }),
        );

        const outcomes = await Promise.allSettled(
          tokens.map((token) => storage.completeWrite(token)),
        );

        const winner = outcomes.findIndex(({ status }) => status === "fulfilled");
        const loser = outcomes.find(({ status }) => status === "rejected");
        expect(winner).not.toBe(-1);
        expect(loser).toEqual({ status: "rejected", reason: expect.any(StorageFailure) });
        expect((loser as PromiseRejectedResult).reason).toMatchObject({ kind: "already-there" });
        expect(
          Buffer.compare(await bytesRead(storage, "race.bin"), contents[winner] ?? Buffer.alloc(0)),
        ).toBe(0);
        const placing = handler.sent.filter(
          (request) =>
            request.path.endsWith("/race.bin") &&
            (size === 1000
              ? request.method === "PUT"
              : request.method === "POST" && "uploadId" in request.query),
        );
        expect(placing).toHaveLength(2);
        for (const request of placing) expect(headerOf(request, "if-none-match")).toBe("*");
      });
    }

    it("lands a write begun at a taken name at the name completing gives, leaving nothing staged", async () => {
      const { storage, prefix } = open();
      await writeWhole(storage, "report.bin", randomBytes(10));
      const content = randomBytes(PART + 10);
      const token = await storage.beginWrite("report.bin", {
        size: content.length,
        mode: "if-free",
        partSize: PART,
      });
      await writeParts(storage, token, content);

      await storage.completeWrite(token, "report (2).bin");

      expect(Buffer.compare(await bytesRead(storage, "report (2).bin"), content)).toBe(0);
      expect((await bucket.keys(prefix)).map((key) => key.slice(prefix.length)).toSorted()).toEqual(
        ["report (2).bin", "report.bin"],
      );
      expect(await bucket.openUploads(prefix)).toEqual([]);
    });

    it("refuses a write in parts begun at a free name, taken while it was sent, at another name", async () => {
      const { storage, prefix } = open();
      const content = randomBytes(PART + 10);
      const token = await storage.beginWrite("late.bin", {
        size: content.length,
        mode: "if-free",
        partSize: PART,
      });
      await writeParts(storage, token, content);
      await writeWhole(storage, "late.bin", randomBytes(10));

      expect(await failureKind(storage.completeWrite(token, "late (2).bin"))).toBe("already-there");
      await storage.abortWrite(token);

      expect(await storage.stat("late (2).bin")).toBeUndefined();
      expect(await bucket.openUploads(prefix)).toEqual([]);
    });

    it("leaves nothing staged after an empty file, its empty part sent or not", async () => {
      const { storage, prefix } = open();
      const sent = await storage.beginWrite("sent.txt", { size: 0, mode: "if-free", partSize: 1 });
      await storage.completeWrite(await storage.writePart(sent, 1, bytesOf(Buffer.alloc(0))));
      await writeWhole(storage, "unsent.txt", Buffer.alloc(0));

      expect((await bucket.keys(prefix)).map((key) => key.slice(prefix.length)).toSorted()).toEqual(
        ["sent.txt", "unsent.txt"],
      );
    });

    it("finds, lists and deletes a folder written without a marker", async () => {
      const { storage, prefix } = open();
      await bucket.put(`${prefix}loose/inside.txt`, "inside");

      expect(await storage.stat("loose")).toEqual(expect.objectContaining({ kind: "folder" }));
      expect((await storage.list("")).entries.map(({ name, kind }) => ({ name, kind }))).toEqual([
        { name: "loose", kind: "folder" },
      ]);
      expect((await storage.list("loose")).entries.map(({ name }) => name)).toEqual(["inside.txt"]);

      await storage.delete("loose");
      expect(await storage.stat("loose")).toBeUndefined();
      expect(await bucket.keys(prefix)).toEqual([]);
    });

    it("moves a folder key by key, reporting each file", async () => {
      const { storage, prefix } = open();
      await storage.makeFolder("album");
      await storage.makeFolder("album/inner");
      for (const path of ["album/a.txt", "album/b.txt", "album/inner/c.txt"]) {
        await writeWhole(storage, path, Buffer.from("four"));
      }
      const progress: TransferProgress[] = [];

      await storage.move("album", "moved", (step) => progress.push(step));

      expect(progress.map(({ files }) => files.done)).toEqual([0, 1, 2, 3]);
      expect(progress.at(-1)).toEqual({
        files: { done: 3, total: 3 },
        bytes: { done: 12, total: 12 },
      });
      expect((await bucket.keys(prefix)).map((key) => key.slice(prefix.length)).toSorted()).toEqual(
        ["moved/", "moved/a.txt", "moved/b.txt", "moved/inner/", "moved/inner/c.txt"],
      );
    });

    it("deletes the keys it copied when a folder's move fails halfway, keeping the folder", async () => {
      const handler = new RecordingHandler();
      const { storage, prefix } = open({ requestHandler: handler });
      await storage.makeFolder("photos");
      for (const path of ["photos/a.txt", "photos/b.txt", "photos/c.txt"]) {
        await writeWhole(storage, path, Buffer.from("four"));
      }
      handler.failWhen = (request) =>
        request.path.endsWith("/kept/b.txt") &&
        headerOf(request, "x-amz-copy-source") !== undefined;

      expect(await failureKind(storage.move("photos", "kept"))).toBe("unreachable");

      expect((await bucket.keys(prefix)).map((key) => key.slice(prefix.length)).toSorted()).toEqual(
        ["photos/", "photos/a.txt", "photos/b.txt", "photos/c.txt"],
      );
    });

    it("reads a byte range, and lets the connection go when a read is dropped", async () => {
      const handler = new RecordingHandler({
        httpAgent: new Agent({ keepAlive: true, maxSockets: 1 }),
      });
      const { storage } = open({ requestHandler: handler });
      const content = randomBytes(MIB);
      await writeWhole(storage, "long.bin", content);

      expect(
        Buffer.compare(
          await bytesRead(storage, "long.bin", { start: 10, end: 19 }),
          content.subarray(10, 20),
        ),
      ).toBe(0);
      for (let dropped = 0; dropped < 3; dropped += 1) {
        const stream = await storage.read("long.bin");
        await new Promise((resolve) => stream.once("readable", resolve));
        stream.destroy();
      }

      // With one socket, a read still holding it would leave this waiting for good.
      expect(await withinSeconds(5, storage.stat("long.bin"))).toEqual(
        expect.objectContaining({ kind: "file", size: MIB }),
      );
    });

    it("answers a wrong key as not allowed and a provider out of reach as unreachable, never holding the secret", async () => {
      const secret = `wrong-${randomBytes(12).toString("hex")}`;
      const refused = open(undefined, { secretAccessKey: secret }).storage;
      const unreachable = open(undefined, {
        endpoint: "http://127.0.0.1:9",
        secretAccessKey: secret,
      }).storage;

      for (const [storage, kind] of [
        [refused, "not-allowed"],
        [unreachable, "unreachable"],
      ] as const) {
        const failure = await storage.stat("any.txt").catch((error: unknown) => error);
        expect(failure).toBeInstanceOf(StorageFailure);
        expect(failure).toMatchObject({ kind });
        expect(String((failure as StorageFailure).message)).not.toContain(secret);
        expect(JSON.stringify(failure)).not.toContain(secret);
      }
    });
  },
);

function bytesOf(bytes: Buffer): Readable {
  return Readable.from([bytes]);
}

async function writeParts(
  storage: FilesSpaceStorage,
  token: WriteToken,
  content: Buffer,
): Promise<void> {
  for (let start = 0, partNumber = 1; start < content.length; start += PART, partNumber += 1) {
    await storage.writePart(token, partNumber, bytesOf(content.subarray(start, start + PART)));
  }
}

async function writeWhole(
  storage: FilesSpaceStorage,
  path: string,
  content: Buffer,
  mode: WriteMode = "if-free",
): Promise<void> {
  const token = await storage.beginWrite(path, {
    size: content.length,
    mode,
    partSize: Math.max(content.length, 1),
  });
  if (content.length > 0) await storage.writePart(token, 1, bytesOf(content));
  await storage.completeWrite(token);
}

async function bytesRead(
  storage: FilesSpaceStorage,
  path: string,
  range?: { start: number; end: number },
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of await storage.read(path, range)) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function headerOf(request: SentRequest, name: string): string | undefined {
  const found = Object.entries(request.headers).find(([key]) => key.toLowerCase() === name);
  return found?.[1];
}

function withinSeconds<T>(seconds: number, call: Promise<T>): Promise<T> {
  return Promise.race([
    call,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`No answer within ${seconds} s.`)), seconds * 1000),
    ),
  ]);
}
