import type { ServerMessage } from "@the-office/contracts";

/** A WebSocket the test opens, feeds and loses as the service would. */
export class FakeWebSocket extends EventTarget {
  readyState: number = WebSocket.CONNECTING;

  send(): void {}

  close(): void {}

  open(): void {
    this.readyState = WebSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }

  receive(message: ServerMessage): void {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) }));
  }

  /** Opens, and confirms the subscription the stream sends as it does. */
  subscribe(): void {
    this.open();
    this.receive({ type: "subscriptions", events: [] });
  }

  lose(code = 1006): void {
    this.dispatchEvent(new CloseEvent("close", { code }));
  }
}
