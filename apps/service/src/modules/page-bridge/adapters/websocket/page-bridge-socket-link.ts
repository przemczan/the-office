import {
  PAGE_BRIDGE_ENDED_CLOSE_CODE,
  PAGE_BRIDGE_TAKEN_CLOSE_CODE,
  pageBridgeClientMessageSchema,
  type PageBridgeClientMessage,
  type PageBridgeServerMessage,
  type PageRequest,
} from "@the-office/contracts";
import type { PageBridgeLink } from "../../ports/page-bridge-link.js";

/** What the link needs of `ws`'s WebSocket, so a test can stand in for it. */
export interface PageBridgeSocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: "message", listener: (data: Buffer | ArrayBuffer | Buffer[]) => void): unknown;
  on(event: "close", listener: () => void): unknown;
}

/** `WebSocket.OPEN`. */
const SOCKET_OPEN = 1;
/** A close reason is at most 123 bytes; the words are cut to fit. */
const CLOSE_REASON_MAX_BYTES = 123;
/** The most a page's message may hold: past it the message is dropped, as no collector needs more. */
const MESSAGE_MAX_BYTES = 2 * 1024 * 1024;

/**
 * One shared tab's socket over `ws` (spec 2.16): text messages in JSON, each read against the
 * contract and dropped when it doesn't fit, since the page is untrusted.
 */
export class PageBridgeSocketLink implements PageBridgeLink {
  private messageListener: ((message: PageBridgeClientMessage) => void) | undefined;
  private closedListener: (() => void) | undefined;
  private closed = false;

  constructor(private readonly socket: PageBridgeSocket) {
    socket.on("message", (data) => this.received(data));
    socket.on("close", () => {
      this.closed = true;
      this.closedListener?.();
    });
  }

  sendRequest(requestId: string, request: PageRequest): void {
    this.send({ type: "request", requestId, request });
  }

  closeAsEnded(reason: string): void {
    this.send({ type: "shareState", state: "ended", reason });
    this.close(PAGE_BRIDGE_ENDED_CLOSE_CODE, reason);
  }

  closeAsTaken(): void {
    this.close(PAGE_BRIDGE_TAKEN_CLOSE_CODE, "The tab's share is open in another socket.");
  }

  onMessage(listener: (message: PageBridgeClientMessage) => void): void {
    this.messageListener = listener;
  }

  onClosed(listener: () => void): void {
    this.closedListener = listener;
    if (this.closed) queueMicrotask(listener);
  }

  private received(data: Buffer | ArrayBuffer | Buffer[]): void {
    const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
    if (bytes.length > MESSAGE_MAX_BYTES) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(bytes.toString("utf8"));
    } catch {
      return;
    }
    const message = pageBridgeClientMessageSchema.safeParse(parsed);
    if (message.success) this.messageListener?.(message.data);
  }

  private send(message: PageBridgeServerMessage): void {
    if (this.socket.readyState !== SOCKET_OPEN) return;
    this.socket.send(JSON.stringify(message));
  }

  private close(code: number, reason: string): void {
    if (this.socket.readyState !== SOCKET_OPEN) return;
    let cut = reason;
    while (Buffer.byteLength(cut) > CLOSE_REASON_MAX_BYTES) cut = cut.slice(0, -1);
    this.socket.close(code, cut);
  }
}
