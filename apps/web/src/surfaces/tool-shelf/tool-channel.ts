import {
  TOOL_PAGES_PATH,
  type ShelfToolCallOutcome,
  type ShelfToolEvent,
} from "@the-office/contracts";

/** What a tool says once it is ready to be handed its end of the channel, and what goes with it. */
const HELLO = "hello";
const CHANNEL = "channel";

/** How long browsers count a press as one, for what a page may do on a press alone. */
const PRESS_COUNTS_MS = 5_000;
const PRESSES = ["pointerdown", "pointerup", "keydown"] as const;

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
    const { id, openLink } = message;
    if (typeof openLink === "string") {
      // Past The Office's own press, only one in the tool can still count: such a link opens then.
      const wait = ownPressAt + PRESS_COUNTS_MS - performance.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      const address = closed ? undefined : pressedLink(openLink);
      if (address) openPressed(address);
    } else if (typeof id === "number" && "call" in message) {
      const answer = await answerOf(message["call"]);
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A port, not a window.
      if (!closed) answerTo.postMessage({ id, ...answer });
    }
  };

  const answerOf = async (call: unknown): Promise<ShelfToolCallOutcome> => {
    try {
      return await makeCall(call);
    } catch {
      // The tool learns nothing of why: the refusal is of The Office's page, not of its call.
      return { refusal: { code: "no-answer", message: "The Office didn't answer." } };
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

/** The address a tool's link opens, on the user's press in the tool alone, and never The Office itself. */
function pressedLink(address: string): URL | undefined {
  if (!navigator.userActivation?.isActive || !URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  return isOfTheOffice(url) ? undefined : url;
}

function isOfTheOffice(url: URL): boolean {
  const host = withoutLastDot(url.hostname);
  return (
    host === withoutLastDot(window.location.hostname) ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    // The URL parser writes each IPv4 address as four numbers, however it was given.
    /^(?:127\.\d+\.\d+\.\d+|0\.0\.0\.0)$/.test(host) ||
    /^\[::(?:1?|ffff:(?:7f[0-9a-f]{2}:[0-9a-f]{1,4}|0:0))\]$/.test(host) ||
    // The Office may answer at another name as well.
    url.pathname.startsWith(`${TOOL_PAGES_PATH}/`)
  );
}

function withoutLastDot(host: string): string {
  return host.replace(/\.$/, "");
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}
