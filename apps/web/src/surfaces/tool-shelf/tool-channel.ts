import {
  shelfToolOpenedRecordSchema,
  type ShelfToolCallOutcome,
  type ShelfToolEvent,
  type ShelfToolOpenedRecord,
} from "@the-office/contracts";
import { ApiError } from "../../api/api-client.ts";
import { linkToOpen } from "../../shell/shelf-tools/tool-link-to-open.ts";

/** What a tool says once it is ready to be handed its end of the channel, and what goes with it. */
const HELLO = "hello";
const CHANNEL = "channel";

/** How long browsers count a press as one, for what a page may do on a press alone. */
const PRESS_COUNTS_MS = 5_000;
const PRESSES = ["pointerdown", "pointerup", "keydown"] as const;

/** The service's answer to a request over the size it reads. */
const TOO_LARGE = 413;

export interface ToolChannelOptions {
  /** The window of the frame the tool was opened in, the one window ever answered. */
  readonly frame: Window;
  /**
   * Makes the call for the tool, and answers once it has ended, so after the user where they are
   * asked first; which tool it is, is the caller's to say, never the tool's.
   */
  readonly makeCall: (call: unknown) => Promise<ShelfToolCallOutcome>;
  /** Opens a link the user pressed in the tool, or asks first; never one of The Office's own. */
  readonly openLink: (address: URL) => void;
  /** Opens a file of the tool's own folder over it, as the user pressed for it in the tool. */
  readonly openFile: (path: string) => Promise<ShelfToolCallOutcome>;
  /** Opens a record in place of the tool, once the tool was answered: it closes the channel. */
  readonly openRecord: (record: ShelfToolOpenedRecord) => void;
}

export interface ToolChannel {
  /** Tells the tool its data changed elsewhere: the names of the values, null when any may have. */
  readonly tellChanged: (names: readonly string[] | null) => void;
  /** Tells the tool of something it declared; one before it said hello isn't kept. */
  readonly tellEvent: (event: ShelfToolEvent) => void;
  /** Nothing the tool sent is handled or answered from here on. */
  readonly close: () => void;
}

/**
 * The page's end of the one channel between an open tool and The Office (spec 2.19, "The way in").
 * The tool is untrusted code: what it sends is forwarded unread, or ignored.
 */
export function openToolChannel({
  frame,
  makeCall,
  openLink: openPressed,
  openFile: openPressedFile,
  openRecord: openPressedRecord,
}: ToolChannelOptions): ToolChannel {
  let port: MessagePort | undefined;
  let closed = false;
  // A press on The Office's own page counts as one here too, such as the one that opened the tool.
  let ownPressAt = performance.now();
  const ownPress = (): void => {
    ownPressAt = performance.now();
  };

  const answerHello = (event: MessageEvent<unknown>): void => {
    // A sandboxed frame's origin is opaque. A second hello is another page in the tool's place.
    if (event.source !== frame || event.origin !== "null" || port !== undefined) return;
    if (!isRecord(event.data) || event.data["office"] !== HELLO) return;
    const { port1, port2 } = new MessageChannel();
    port = port1;
    port1.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
      if (!closed) void handle(data, port1);
    });
    port1.start();
    frame.postMessage({ office: CHANNEL }, "*", [port2]);
  };

  const handle = async (message: unknown, answerTo: MessagePort): Promise<void> => {
    if (!isRecord(message)) return;
    const { id, openLink, openFile } = message;
    if (typeof openLink === "string") {
      const address = (await pressedInTool()) ? linkToOpen(openLink) : undefined;
      if (address) openPressed(address);
      return;
    }
    if (typeof id !== "number") return;
    if ("openRecord" in message) return handleOpenRecord(id, message["openRecord"], answerTo);
    const answer = await answerOf(async () => {
      if ("call" in message) return makeCall(message["call"]);
      if (typeof openFile !== "string") return undefined;
      return (await pressedInTool()) ? openPressedFile(openFile) : FILE_NOT_PRESSED;
    });
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A port, not a window.
    if (answer && !closed) answerTo.postMessage({ id, ...answer });
  };

  /** The tool hears whether it may open records, and nothing of the one it named. */
  const handleOpenRecord = async (
    id: number,
    named: unknown,
    answerTo: MessagePort,
  ): Promise<void> => {
    const { data: record } = shelfToolOpenedRecordSchema.safeParse(named);
    const answer = await answerOf(async () => {
      if (record === undefined) return NO_RECORD;
      if (!(await pressedInTool())) return RECORD_NOT_PRESSED;
      return makeCall({ call: "open-record", record });
    });
    if (closed) return;
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A port, not a window.
    answerTo.postMessage({ id, ...answer });
    if (record !== undefined && !("refusal" in answer)) openPressedRecord(record);
  };

  /**
   * Whether the user pressed in the tool just now, waiting until a press on The Office's own page,
   * one made meanwhile too, can't be it.
   */
  const pressedInTool = async (): Promise<boolean> => {
    for (;;) {
      if (closed) return false;
      const wait = ownPressAt + PRESS_COUNTS_MS - performance.now();
      if (wait <= 0) return navigator.userActivation?.isActive === true;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  };

  window.addEventListener("message", answerHello);
  for (const press of PRESSES) window.addEventListener(press, ownPress, { capture: true });
  return {
    tellChanged: (changed) => port?.postMessage({ changed }),
    tellEvent: (event) => port?.postMessage({ event }),
    close: () => {
      closed = true;
      window.removeEventListener("message", answerHello);
      for (const press of PRESSES) window.removeEventListener(press, ownPress, { capture: true });
      port?.close();
    },
  };
}

const FILE_NOT_PRESSED = wrongCall("A file opens on the user's press alone.");
const RECORD_NOT_PRESSED = wrongCall("A record opens on the user's press alone.");
const NO_RECORD = wrongCall(
  'A record to open is a "task", an "idea" or an "initiative", by its id.',
);

function wrongCall(message: string): ShelfToolCallOutcome {
  return { refusal: { code: "wrong-call", message } };
}

async function answerOf<Outcome>(
  handled: () => Promise<Outcome>,
): Promise<Outcome | ShelfToolCallOutcome> {
  try {
    return await handled();
  } catch (error) {
    if (error instanceof ApiError && error.status === TOO_LARGE) {
      return { refusal: { code: "limit", message: "That is too much for one call." } };
    }
    // The tool learns nothing of why: the refusal is of The Office's page, not of its call.
    return { refusal: { code: "no-answer", message: "The Office didn't answer." } };
  }
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}
