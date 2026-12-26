import type {
  ServerMessage,
  ShelfTool,
  ShelfToolDataWebEvent,
  ShelfToolEventWebEvent,
  ShelfToolRecordWebEvent,
} from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { vi } from "vitest";
import { EventStreamProvider, useConnectedEventStream } from "../../api/event-stream-provider.tsx";
import { shelfToolEventInvalidations } from "../../api/shelf-tools.ts";
import type { Answers } from "../../shell/page.fixtures.tsx";
import { OpenToolContext } from "./open-tool-context.ts";
import { TOOL_ID } from "./tool-shelf.fixtures.ts";

export const PASSES = `/api/shelf-tools/${TOOL_ID}/page-passes`;

export const opensVersionOne: Answers = {
  [`POST ${PASSES}`]: () => ({
    status: 201,
    body: { pass: "a-pass", address: "/tool-pages/a-pass/index.html", version: 1 },
  }),
  [`DELETE ${PASSES}/a-pass`]: () => ({ status: 204 }),
};

let socket: FakeWebSocket | undefined;

/** A page of one tab of an open tool, hearing the events `tell` sends. */
export function tabOf(tool: ShelfTool, tab: ReactNode): () => ReactNode {
  return () => (
    <EventStreamProvider
      invalidations={shelfToolEventInvalidations}
      cacheUpdates={{}}
      onSignedOut={() => undefined}
      openWebSocket={() => {
        socket = new FakeWebSocket();
        return socket as unknown as WebSocket;
      }}
    >
      <OpenToolContext value={tool}>
        <Connected />
        {tab}
      </OpenToolContext>
    </EventStreamProvider>
  );
}

/** A WebSocket the test feeds as the service would. */
class FakeWebSocket extends EventTarget {
  readyState: number = WebSocket.OPEN;

  send(): void {}

  close(): void {}

  receive(message: ServerMessage): void {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) }));
  }
}

function Connected(): ReactNode {
  useConnectedEventStream(true);
  return null;
}

export function tell(
  event: ShelfToolDataWebEvent | ShelfToolEventWebEvent | ShelfToolRecordWebEvent,
): void {
  act(() => socket?.receive({ type: "event", event }));
}

export const frameOf = (page: HTMLElement): HTMLIFrameElement | null =>
  page.querySelector("iframe");

/** Says hello from the frame as `office.js` does, and gives the end of the channel it is handed. */
export function helloFrom(frame: HTMLIFrameElement | null): MessagePort {
  const opened = frame?.contentWindow;
  if (!opened) throw new Error("The tool's frame isn't open.");
  let port: MessagePort | undefined;
  vi.spyOn(opened, "postMessage").mockImplementation((...sent: readonly unknown[]) => {
    [port] = sent[2] as [MessagePort];
  });
  const hello = new MessageEvent("message", { data: { office: "hello" }, origin: "null" });
  Object.defineProperty(hello, "source", { value: opened });
  window.dispatchEvent(hello);
  if (port === undefined) throw new Error("The frame was handed no port.");
  return port;
}
