import {
  EMULATOR_SCREEN_ENDED_CLOSE_CODE,
  EMULATOR_SCREEN_LOST_MS,
  emulatorScreenPath,
} from "@the-office/contracts";
import { SIGNED_OUT_CLOSE_CODE } from "./event-stream.ts";

/** What comes to whoever watches an emulator's screen. */
export interface EmulatorScreenWatcher {
  /** The screen as it is now, a PNG; the next comes once this one is drawn, or couldn't be. */
  draw(png: ArrayBuffer): Promise<void>;
  /** The picture is drawn, and its connection still holds. */
  shown(): void;
  /** The connection was lost, and is tried again until a picture comes. */
  lost(): void;
  /** The emulator ended: nothing more comes. */
  ended(): void;
}

export interface EmulatorScreenOptions {
  /** Where the page is, for the socket's address; the browser's own by default. */
  readonly location?: Pick<Location, "protocol" | "host">;
  /** Opens the socket; the browser's `WebSocket` by default (tests give their own). */
  readonly openWebSocket?: (url: string) => WebSocket;
}

const TRY_AGAIN_AFTER_MS = [1_000, 2_000, 5_000, 10_000] as const;
const ANSWER = "";

/**
 * Watches an emulator's screen over its WebSocket (`emulatorScreenPath`), connecting again whenever
 * it is lost, until the answer is called.
 */
export function watchEmulatorScreen(
  emulatorId: string,
  watcher: EmulatorScreenWatcher,
  {
    location = window.location,
    openWebSocket = (url) => new WebSocket(url),
  }: EmulatorScreenOptions = {},
): () => void {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${protocol}//${location.host}${emulatorScreenPath(emulatorId)}`;
  /** The connection now; undefined between two, and once it is over. */
  let socket: WebSocket | undefined;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    const opened = openWebSocket(url);
    socket = opened;
    opened.binaryType = "arraybuffer";
    waitForMessage(opened);
    opened.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
      if (socket === opened && data instanceof ArrayBuffer) void received(opened, data);
    });
    opened.addEventListener("close", ({ code }) => closed(opened, code));
  };
  // A connection that drops without a word, as a phone's does, never closes by itself.
  const waitForMessage = (opened: WebSocket) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      opened.close();
      closed(opened);
    }, EMULATOR_SCREEN_LOST_MS);
  };
  const received = async (opened: WebSocket, png: ArrayBuffer) => {
    failures = 0;
    waitForMessage(opened);
    // One that can't be drawn is answered too, or no other would come.
    const drawn = png.byteLength > 0 && (await isDrawn(watcher.draw(png)));
    // Lost or stopped while it was being drawn.
    if (socket !== opened) return;
    if (drawn) watcher.shown();
    if (opened.readyState === WebSocket.OPEN) opened.send(ANSWER);
  };
  const closed = (which: WebSocket, code?: number) => {
    if (socket !== which) return;
    socket = undefined;
    clearTimeout(timer);
    if (code === EMULATOR_SCREEN_ENDED_CLOSE_CODE) {
      watcher.ended();
      return;
    }
    watcher.lost();
    if (code === SIGNED_OUT_CLOSE_CODE) return;
    const wait = TRY_AGAIN_AFTER_MS[Math.min(failures, TRY_AGAIN_AFTER_MS.length - 1)];
    failures += 1;
    timer = setTimeout(connect, wait);
  };
  connect();
  return () => {
    const last = socket;
    socket = undefined;
    clearTimeout(timer);
    last?.close();
  };
}

function isDrawn(drawing: Promise<void>): Promise<boolean> {
  return drawing.then(
    () => true,
    () => false,
  );
}
