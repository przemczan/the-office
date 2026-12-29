import {
  EMULATOR_SCREEN_ENDED_CLOSE_CODE,
  EMULATOR_SCREEN_LOST_MS,
  emulatorScreenPath,
} from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchEmulatorScreen, type EmulatorScreenWatcher } from "./emulator-screen.ts";
import { SIGNED_OUT_CLOSE_CODE } from "./event-stream.ts";

class ScreenSocket extends EventTarget {
  binaryType = "blob";
  readyState: number = WebSocket.OPEN;
  readonly answers: string[] = [];

  constructor(readonly url: string) {
    super();
  }

  send(answer: string): void {
    this.answers.push(answer);
  }

  close(): void {
    this.readyState = WebSocket.CLOSING;
  }

  async shows(...bytes: number[]): Promise<void> {
    this.dispatchEvent(new MessageEvent("message", { data: new Uint8Array(bytes).buffer }));
    await vi.advanceTimersByTimeAsync(0);
  }

  closes(code: number): void {
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
}

const TRY_AGAIN = 1013;

let sockets: ScreenSocket[];
let stop: () => void;
const watcher = {
  draw: vi.fn<EmulatorScreenWatcher["draw"]>(),
  shown: vi.fn<() => void>(),
  lost: vi.fn<() => void>(),
  ended: vi.fn<() => void>(),
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  watcher.draw.mockResolvedValue(undefined);
  sockets = [];
  stop = watchEmulatorScreen("e1", watcher, {
    location: { protocol: "https:", host: "office.example" },
    openWebSocket: (url) => {
      const socket = new ScreenSocket(url);
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  });
});

afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe("watching an emulator's screen", () => {
  it("answers each picture once it is drawn, one that can't be drawn too", async () => {
    const [socket] = sockets;
    expect(socket!.url).toBe(`wss://office.example${emulatorScreenPath("e1")}`);
    const drawn = new EventTarget();
    watcher.draw.mockReturnValueOnce(
      new Promise((resolve) => drawn.addEventListener("drawn", () => resolve())),
    );

    await socket!.shows(1);
    expect(socket!.answers).toHaveLength(0);
    expect(watcher.shown).not.toHaveBeenCalled();
    drawn.dispatchEvent(new Event("drawn"));
    await vi.advanceTimersByTimeAsync(0);
    expect(socket!.answers).toHaveLength(1);
    expect(watcher.shown).toHaveBeenCalledOnce();

    watcher.draw.mockRejectedValueOnce(new Error("Not a picture."));
    await socket!.shows(2);
    expect(socket!.answers).toHaveLength(2);
    expect(watcher.shown).toHaveBeenCalledOnce();
  });

  it("stays lost when the picture being drawn as the connection dropped is drawn after it", async () => {
    const drawn = new EventTarget();
    watcher.draw.mockReturnValueOnce(
      new Promise((resolve) => drawn.addEventListener("drawn", () => resolve())),
    );
    await sockets[0]!.shows(1);

    sockets[0]!.closes(TRY_AGAIN);
    drawn.dispatchEvent(new Event("drawn"));
    await vi.advanceTimersByTimeAsync(0);

    expect(watcher.lost).toHaveBeenCalledOnce();
    expect(watcher.shown).not.toHaveBeenCalled();
  });

  it("answers an empty message, drawing nothing", async () => {
    await sockets[0]!.shows();

    expect(watcher.draw).not.toHaveBeenCalled();
    expect(sockets[0]!.answers).toHaveLength(1);
  });

  it("tries again after a growing wait, from the start once a message came", async () => {
    sockets[0]!.closes(TRY_AGAIN);
    expect(watcher.lost).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);

    sockets[1]!.closes(TRY_AGAIN);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(3);

    await sockets[2]!.shows(1);
    sockets[2]!.closes(TRY_AGAIN);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(4);
  });

  it("takes a connection silent for too long as lost", async () => {
    await vi.advanceTimersByTimeAsync(EMULATOR_SCREEN_LOST_MS);

    expect(watcher.lost).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    // The late close of the one given up on changes nothing.
    sockets[0]!.closes(1006);
    expect(watcher.lost).toHaveBeenCalledOnce();
  });

  it.each([
    ["the emulator ended", EMULATOR_SCREEN_ENDED_CLOSE_CODE, 1, 0],
    ["this device was signed out", SIGNED_OUT_CLOSE_CODE, 0, 1],
  ])("doesn't try again once %s", async (_why, code, ended, lost) => {
    sockets[0]!.closes(code);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(sockets).toHaveLength(1);
    expect(watcher.ended).toHaveBeenCalledTimes(ended);
    expect(watcher.lost).toHaveBeenCalledTimes(lost);
  });

  it("closes the connection and tells nothing more once stopped", async () => {
    stop();

    expect(sockets[0]!.readyState).toBe(WebSocket.CLOSING);
    sockets[0]!.closes(1005);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
    expect(watcher.lost).not.toHaveBeenCalled();
  });
});
