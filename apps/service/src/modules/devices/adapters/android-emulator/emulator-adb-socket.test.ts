import { once } from "node:events";
import { Duplex } from "node:stream";
import { setImmediate as nextTurn } from "node:timers/promises";
import {
  DEVICE_FRAME_TYPES,
  encodeFrame,
  FrameReader,
  type DeviceFrame,
  type DeviceFrameType,
} from "@the-office/contracts";
import { describe, expect, it, vi } from "vitest";
import { EmulatorAdbSocket } from "./emulator-adb-socket.js";

/** One connection to the emulator's adb: keeps what it is sent, and says what a test pushes. */
class FakeAdb extends Duplex {
  readonly received: string[] = [];
  /** Whether it takes what it is sent only once `takeAll` is called. */
  holds = false;
  private readonly held: (() => void)[] = [];

  override _read(): void {
    // It says only what a test pushes.
  }

  override _write(chunk: Buffer, _encoding: BufferEncoding, done: () => void): void {
    this.received.push(chunk.toString());
    if (this.holds) this.held.push(done);
    else done();
  }

  takeAll(): void {
    this.held.splice(0).forEach((done) => done());
  }
}

function connected() {
  const connections: FakeAdb[] = [];
  const socket = new EmulatorAdbSocket(() => {
    const adb = new FakeAdb();
    connections.push(adb);
    return adb;
  });
  const reader = new FrameReader();
  const told: { type: DeviceFrameType; channel: number; text: string }[] = [];
  socket.on("message", (bytes: Buffer, isBinary: boolean) => {
    expect(isBinary).toBe(true);
    for (const { type, channel, payload } of reader.push(bytes)) {
      told.push({ type, channel, text: Buffer.from(payload).toString() });
    }
  });
  const send = (...frames: DeviceFrame[]) =>
    new Promise<void>((taken) => {
      socket.send(Buffer.concat(frames.map(encodeFrame)), () => taken());
    });
  const adb = (index: number): FakeAdb => {
    const connection = connections[index];
    if (connection === undefined) throw new Error(`No connection ${index}.`);
    return connection;
  };
  return { socket, send, told, adb, connections };
}

function frame(type: DeviceFrameType, channel: number, text = ""): DeviceFrame {
  return { type, channel, payload: Buffer.from(text) };
}

const open = (channel: number) => frame(DEVICE_FRAME_TYPES.open, channel);
const data = (channel: number, text: string) => frame(DEVICE_FRAME_TYPES.data, channel, text);
const close = (channel: number) => frame(DEVICE_FRAME_TYPES.close, channel);

const state = (value: string) => JSON.stringify({ type: "state", state: value, endpoint: null });

describe("the emulator's adb socket", () => {
  it("carries bytes both ways on a channel's own connection", async () => {
    const { send, told, adb } = connected();

    await send(open(1), data(1, "CNXN"));
    adb(0).push("OKAY");
    await nextTurn();

    expect(adb(0).received).toEqual(["CNXN"]);
    expect(told).toEqual([{ type: DEVICE_FRAME_TYPES.data, channel: 1, text: "OKAY" }]);
  });

  it("keeps two channels' bytes apart", async () => {
    const { send, told, adb } = connected();

    await send(open(1), open(2), data(2, "two"), data(1, "one"));
    adb(1).push("from two");
    adb(0).push("from one");
    await nextTurn();

    expect(adb(0).received).toEqual(["one"]);
    expect(adb(1).received).toEqual(["two"]);
    expect(told.map(({ channel, text }) => [channel, text])).toEqual([
      [2, "from two"],
      [1, "from one"],
    ]);
  });

  it("reads a frame however its bytes are cut, telling each piece was taken", async () => {
    const { socket, adb } = connected();
    const bytes = Buffer.concat([open(1), data(1, "CNXN")].map(encodeFrame));
    const taken = vi.fn<() => void>();

    socket.send(bytes.subarray(0, 4), taken);
    socket.send(bytes.subarray(4), taken);
    await nextTurn();

    expect(taken).toHaveBeenCalledTimes(2);
    expect(adb(0).received).toEqual(["CNXN"]);
  });

  it("tells a send was taken only once the emulator's adb took it, counting what waits", async () => {
    const { socket, send, adb } = connected();
    await send(open(1));
    adb(0).holds = true;
    const taken = vi.fn<() => void>();

    void send(data(1, "12345")).then(taken);
    await nextTurn();
    expect(taken).not.toHaveBeenCalled();
    expect(socket.bufferedAmount).toBe(5);

    adb(0).takeAll();
    await nextTurn();
    expect(taken).toHaveBeenCalled();
    expect(socket.bufferedAmount).toBe(0);
  });

  it("ends the connection the helper closes, and tells it nothing back", async () => {
    const { send, told, adb } = connected();
    await send(open(1), data(1, "bye"));
    const closed = once(adb(0), "close");

    await send(close(1));
    await closed;
    await nextTurn();

    expect(adb(0).writableFinished).toBe(true);
    expect(told).toEqual([]);
  });

  it("tells the helper a connection the emulator's adb closed", async () => {
    const { send, told, adb } = connected();
    await send(open(1));

    adb(0).destroy();
    await nextTurn();

    expect(told).toEqual([{ type: DEVICE_FRAME_TYPES.close, channel: 1, text: "" }]);
  });

  it("closes the channel of a connection that errors, and doesn't throw", async () => {
    const { send, told, adb } = connected();
    await send(open(1), open(2));

    adb(0).destroy(new Error("connect ECONNREFUSED"));
    await nextTurn();
    await send(data(1, "late"), data(2, "still here"));

    expect(told).toEqual([{ type: DEVICE_FRAME_TYPES.close, channel: 1, text: "" }]);
    expect(adb(0).received).toEqual([]);
    expect(adb(1).received).toEqual(["still here"]);
  });

  it("drops the connection a channel had when it is opened again", async () => {
    const { send, told, adb } = connected();
    await send(open(1));

    await send(open(1), data(1, "new"));
    await nextTurn();

    expect(adb(0).destroyed).toBe(true);
    expect(adb(1).received).toEqual(["new"]);
    expect(told).toEqual([]);
  });

  it("holds what the emulator's adb says while paused, on a channel opened meanwhile too", async () => {
    const { socket, send, told, adb } = connected();
    await send(open(1));

    socket.pause();
    await send(open(2));
    adb(0).push("one");
    adb(1).push("two");
    await nextTurn();
    expect(told).toEqual([]);

    socket.resume();
    await nextTurn();
    expect(told.map(({ text }) => text)).toEqual(["one", "two"]);
  });

  it("drops every connection once the helper's state isn't connected", async () => {
    const { socket, send, told, adb } = connected();
    await send(open(1), open(2));

    socket.send(state("connected"));
    expect([adb(0).destroyed, adb(1).destroyed]).toEqual([false, false]);

    socket.send(state("waiting-for-run-environment"));
    await nextTurn();
    expect([adb(0).destroyed, adb(1).destroyed]).toEqual([true, true]);
    expect(told).toEqual([]);
  });

  it("ends its connections when closed, and says it closed once", async () => {
    const { socket, send, told, adb } = connected();
    const closed = vi.fn<() => void>();
    socket.on("close", closed);
    await send(open(1), open(2));

    socket.close();
    socket.close();
    await nextTurn();

    expect([adb(0).destroyed, adb(1).destroyed]).toEqual([true, true]);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(socket.readyState).not.toBe(1);
    expect(told).toEqual([]);
  });
});
