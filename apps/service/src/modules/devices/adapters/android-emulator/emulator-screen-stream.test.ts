import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Http2Server, type ServerHttp2Stream } from "node:http2";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followScreenStream, screenshotWithin } from "./emulator-screen-stream.js";
import { framed, screenshotRequest } from "./screenshot-messages.js";

interface Call {
  readonly path: string | undefined;
  readonly stream: ServerHttp2Stream;
  readonly request: Promise<Buffer>;
}

let folder: string;
let socketPath: string;
let control: Http2Server;
let calls: Call[];
let stop: () => void;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-screen-"));
  socketPath = join(folder, "screen.sock");
  calls = [];
  stop = () => undefined;
  control = createServer();
  control.on("stream", (stream, headers) => {
    stream.on("error", () => undefined);
    const request = stream.toArray().then((chunks) => Buffer.concat(chunks));
    calls.push({ path: headers[":path"], stream, request });
    stream.respond({ ":status": 200, "content-type": "application/grpc" });
  });
  await new Promise<void>((listening) => control.listen(socketPath, listening));
});

afterEach(async () => {
  stop();
  await new Promise((closed) => control.close(closed));
  await rm(folder, { recursive: true, force: true });
});

/** An `Image` with its format before its bytes, as the emulator sends it. */
function image(png: Buffer): Buffer {
  const length = [(png.length % 128) | 128, Math.floor(png.length / 128)];
  return Buffer.concat([Buffer.from([0x0a, 2, 0x18, 9, 0x22, ...length]), png]);
}

async function followed() {
  const pictures: Buffer[] = [];
  const cameAt: number[] = [];
  const lost = vi.fn<() => void>();
  stop = followScreenStream(socketPath, {
    picture: (png) => {
      pictures.push(Buffer.from(png));
      cameAt.push(performance.now());
    },
    lost,
  });
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  return { pictures, cameAt, lost, call: calls[0]! };
}

describe("following an emulator's screen", () => {
  it("asks for PNGs that fit in 1200 × 1200", async () => {
    const { call } = await followed();

    expect(call.path).toBe("/android.emulation.control.EmulatorController/streamScreenshot");
    expect(await call.request).toEqual(
      Buffer.from([0, 0, 0, 0, 6, 0x18, 0xb0, 0x09, 0x20, 0xb0, 0x09]),
    );
  });

  it("gives a picture that arrives in parts whole", async () => {
    const { pictures, call } = await followed();
    const png = Buffer.alloc(300, 7);
    const message = framed(image(png));

    call.stream.write(message.subarray(0, 3));
    await delay(20);
    call.stream.write(message.subarray(3, 100));
    await delay(20);
    call.stream.write(message.subarray(100));

    await vi.waitFor(() => expect(pictures).toEqual([png]));
  });

  it("gives only the newest of those that came together, then waits before the next", async () => {
    const { pictures, cameAt, call } = await followed();
    const [one, two, three] = [1, 2, 3].map((byte) => Buffer.alloc(200, byte));

    call.stream.write(Buffer.concat([framed(image(one!)), framed(image(two!))]));
    await vi.waitFor(() => expect(pictures).toEqual([two]));
    call.stream.write(framed(image(three!)));

    await vi.waitFor(() => expect(pictures).toEqual([two, three]));
    // A timer may fire a little early.
    expect(cameAt[1]! - cameAt[0]!).toBeGreaterThan(90);
  });

  it("gives none for an image without a picture", async () => {
    const { pictures, lost, call } = await followed();

    call.stream.write(framed(Buffer.from([0x0a, 2, 0x18, 9])));
    await delay(50);

    expect(pictures).toEqual([]);
    expect(lost).not.toHaveBeenCalled();
  });

  it.each([
    ["the emulator ends the stream", (stream: ServerHttp2Stream) => stream.end()],
    ["the emulator is gone", (stream: ServerHttp2Stream) => stream.session?.destroy()],
    ["it sends what can't be read", (stream: ServerHttp2Stream) => stream.write("not gRPC")],
  ])("says once that it is lost when %s", async (_when, end) => {
    const { lost, call } = await followed();

    end(call.stream);
    await vi.waitFor(() => expect(lost).toHaveBeenCalled());
    await delay(30);

    expect(lost).toHaveBeenCalledOnce();
  });

  it("says it is lost when nothing answers at the socket", async () => {
    const lost = vi.fn<() => void>();

    followScreenStream(join(folder, "none.sock"), { picture: () => undefined, lost });

    await vi.waitFor(() => expect(lost).toHaveBeenCalledOnce());
  });

  it("ends the stream and says nothing once stopped", async () => {
    const { lost, call } = await followed();
    const closed = new Promise((resolve) => call.stream.on("close", resolve));

    stop();
    await closed;

    expect(lost).not.toHaveBeenCalled();
  });
});

describe("a screenshot of an emulator", () => {
  it("is asked for as large as the screen, then smaller while it is too large", async () => {
    const taken = screenshotWithin(socketPath, 250);
    const small = Buffer.alloc(200, 2);

    await vi.waitFor(() => expect(calls).toHaveLength(1));
    calls[0]!.stream.write(framed(image(Buffer.alloc(300, 1))));
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    calls[1]!.stream.write(framed(image(small)));

    expect(Buffer.from(await taken)).toEqual(small);
    expect(await Promise.all(calls.map(({ request }) => request))).toEqual([
      screenshotRequest(2400),
      screenshotRequest(1800),
    ]);
  });

  it("is asked for again, smaller, when it hardly compressed", async () => {
    const taken = screenshotWithin(socketPath, 250);
    const wholeScreenUncompressed = Buffer.alloc(1080 * 2400 * 4, 1);

    await vi.waitFor(() => expect(calls).toHaveLength(1));
    calls[0]!.stream.write(framed(image(wholeScreenUncompressed)));
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    calls[1]!.stream.write(framed(image(Buffer.alloc(200, 2))));

    expect(await taken).toHaveLength(200);
  });

  it("fails in words when the emulator ends first", async () => {
    const why = screenshotWithin(socketPath, 250).catch((error: Error) => error.message);
    await vi.waitFor(() => expect(calls).toHaveLength(1));

    calls[0]!.stream.end();

    expect(await why).toMatch(/^The emulator sent no picture of its screen/);
  });
});
