import { EventEmitter } from "node:events";
import type { Duplex } from "node:stream";
import {
  DEVICE_FRAME_TYPES,
  deviceRelayServerMessageSchema,
  encodeFrame,
  FrameReader,
  type DeviceFrame,
  type DeviceFrameType,
} from "@the-office/contracts";
import type { RelaySocket } from "../websocket/device-relay-link.js";
import { AdbConnectionUse } from "./adb-connection-use.js";

/** `WebSocket.OPEN` and `WebSocket.CLOSED`. */
const OPEN = 1;
const CLOSED = 3;
const NO_BYTES = new Uint8Array();

/**
 * The service in the browser's place on an Android emulator's relay (spec §2.13.1, "The way in"):
 * each connection a command's adb opens to the helper is one of its own to the emulator's adb,
 * which `connect` opens. Each side waits for the other, as over a real socket. `used` is called as
 * bytes travel, but for those with which adb only connects.
 */
export class EmulatorAdbSocket extends EventEmitter implements RelaySocket {
  readyState = OPEN;
  private readonly reader = new FrameReader();
  private readonly channels = new Map<number, Duplex>();
  private readonly uses = new WeakMap<Duplex, AdbConnectionUse>();
  private paused = false;

  constructor(
    private readonly connect: () => Duplex,
    private readonly used: () => void = () => undefined,
  ) {
    super();
  }

  /** What the emulator's adb hasn't taken yet. */
  get bufferedAmount(): number {
    let waiting = 0;
    for (const channel of this.channels.values()) waiting += channel.writableLength;
    return waiting;
  }

  send(data: Uint8Array | string, callback: (error?: Error) => void = () => undefined): void {
    if (typeof data === "string") {
      this.stateTold(data);
      queueMicrotask(callback);
      return;
    }
    const frames = this.reader.push(data);
    let waiting = frames.length;
    if (waiting === 0) queueMicrotask(callback);
    const taken = () => {
      waiting -= 1;
      if (waiting === 0) callback();
    };
    for (const frame of frames) this.fromHelper(frame, taken);
  }

  close(): void {
    if (this.readyState !== OPEN) return;
    this.readyState = CLOSED;
    this.dropChannels();
    this.emit("close");
  }

  pause(): void {
    this.paused = true;
    for (const channel of this.channels.values()) channel.pause();
  }

  resume(): void {
    this.paused = false;
    for (const channel of this.channels.values()) channel.resume();
  }

  /** A helper that isn't connected any more took its connections with it, and closes none itself. */
  private stateTold(text: string): void {
    const message = deviceRelayServerMessageSchema.parse(JSON.parse(text));
    if (message.type === "state" && message.state !== "connected") this.dropChannels();
  }

  /** Tells once the emulator's adb took the frame, or its connection is gone. */
  private fromHelper(frame: DeviceFrame, taken: () => void): void {
    const channel = this.channels.get(frame.channel);
    switch (frame.type) {
      case DEVICE_FRAME_TYPES.open:
        this.open(frame.channel);
        break;
      case DEVICE_FRAME_TYPES.data:
        if (channel === undefined) break;
        if (this.uses.get(channel)?.sentToDevice(frame.payload) === true) this.used();
        channel.write(frame.payload, () => taken());
        return;
      case DEVICE_FRAME_TYPES.close:
        this.channels.delete(frame.channel);
        channel?.end(() => channel.destroy());
        break;
    }
    queueMicrotask(taken);
  }

  private open(id: number): void {
    this.channels.get(id)?.destroy();
    const channel = this.connect();
    this.channels.set(id, channel);
    const use = new AdbConnectionUse();
    this.uses.set(channel, use);
    const isOpen = () => this.channels.get(id) === channel;
    channel.on("data", (chunk: Buffer) => {
      if (!isOpen()) return;
      if (use.inUse) this.used();
      this.toHelper(DEVICE_FRAME_TYPES.data, id, chunk);
    });
    // Its close follows, which is what the helper is told.
    channel.on("error", () => undefined);
    channel.on("close", () => {
      if (!isOpen()) return;
      this.channels.delete(id);
      this.toHelper(DEVICE_FRAME_TYPES.close, id, NO_BYTES);
    });
    if (this.paused) channel.pause();
  }

  private toHelper(type: DeviceFrameType, channel: number, payload: Uint8Array): void {
    this.emit("message", Buffer.from(encodeFrame({ type, channel, payload })), true);
  }

  private dropChannels(): void {
    const dropped = [...this.channels.values()];
    this.channels.clear();
    for (const channel of dropped) channel.destroy();
  }
}
