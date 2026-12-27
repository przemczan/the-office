// @vitest-environment jsdom
import type { ShelfToolCallOutcome, ShelfToolEvent } from "@the-office/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/api-client.ts";
import { heldAnswer } from "../../shell/page.fixtures.tsx";
import { openToolChannel, type ToolChannel, type ToolChannelOptions } from "./tool-channel.ts";

type MakeCall = (call: unknown) => Promise<ShelfToolCallOutcome>;

const EVENT: ShelfToolEvent = {
  id: "0d8c7a4e-3f51-4a0e-8b57-6a2f1f0f9c01",
  kind: "task.done",
  record: "a-task",
  at: "2026-12-26T10:00:00.000Z",
};

let channel: ToolChannel | undefined;
const ports: MessagePort[] = [];

afterEach(() => {
  channel?.close();
  for (const port of ports.splice(0)) port.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const handed = vi.fn<(message: unknown, origin: string, ports: readonly MessagePort[]) => void>();
const FRAME = { postMessage: handed } as unknown as Window;

const pressed = vi.fn<(address: URL) => void>();
const openFile = vi.fn<(path: string) => Promise<ShelfToolCallOutcome>>();

function open(makeCall: MakeCall = async () => ({ answer: "done" })): void {
  handed.mockReset();
  pressed.mockReset();
  openFile.mockReset().mockResolvedValue({ answer: null });
  channel = openToolChannel({
    frame: FRAME,
    makeCall,
    openLink: pressed,
    openFile,
    openRecord: vi.fn<ToolChannelOptions["openRecord"]>(),
  });
}

function sayHello(source: unknown = FRAME, origin = "null"): void {
  const event = new MessageEvent("message", { data: { office: "hello" }, origin });
  Object.defineProperty(event, "source", { value: source });
  window.dispatchEvent(event);
}

/** The tool's end, as the frame was handed it, with all it hears. */
function toolsEnd(): { readonly port: MessagePort; readonly heard: unknown[] } {
  sayHello();
  const port = handed.mock.calls[0]?.[2][0];
  if (port === undefined) throw new Error("The frame was handed no port.");
  ports.push(port);
  const heard: unknown[] = [];
  port.addEventListener("message", ({ data }) => heard.push(data));
  port.start();
  return { port, heard };
}

describe("a tool's channel", () => {
  it("is handed to the tool's own frame alone, once", () => {
    open();

    sayHello(window);
    sayHello(FRAME, "https://example.com");
    expect(handed).not.toHaveBeenCalled();

    sayHello();
    sayHello();
    expect(handed).toHaveBeenCalledOnce();
    expect(handed).toHaveBeenCalledWith({ office: "channel" }, "*", [expect.any(MessagePort)]);
  });

  it("forwards a call unread and answers it by its number, ignoring what is no call", async () => {
    const makeCall = vi.fn<MakeCall>(async () => ({ answer: { names: [] } }));
    open(makeCall);
    const { port, heard } = toolsEnd();

    port.postMessage("hello");
    port.postMessage({ id: "1", call: {} });
    port.postMessage({ id: 1 });
    port.postMessage({ id: 2, call: { call: "data.list", more: true } });

    await vi.waitFor(() => expect(heard).toEqual([{ id: 2, answer: { names: [] } }]));
    expect(makeCall.mock.calls).toEqual([[{ call: "data.list", more: true }]]);
  });

  it("tells the tool an event once it said hello, and keeps none from before", async () => {
    open();
    channel?.tellEvent({ ...EVENT, record: "too early" });
    const { heard } = toolsEnd();
    channel?.tellEvent(EVENT);

    await vi.waitFor(() => expect(heard).toEqual([{ event: EVENT }]));
  });

  it("says The Office didn't answer when the request fails, and nothing of why", async () => {
    open(async () => {
      throw new Error("Sign in to The Office first.");
    });
    const { port, heard } = toolsEnd();

    port.postMessage({ id: 1, call: {} });

    await vi.waitFor(() =>
      expect(heard).toEqual([
        { id: 1, refusal: { code: "no-answer", message: "The Office didn't answer." } },
      ]),
    );
  });

  it("says a call too large to read is past the limit", async () => {
    open(async () => {
      throw new ApiError(413, "request entity too large");
    });
    const { port, heard } = toolsEnd();

    port.postMessage({ id: 1, call: {} });

    await vi.waitFor(() => expect(heard).toMatchObject([{ id: 1, refusal: { code: "limit" } }]));
  });

  it("opens a file on the user's press in the tool alone, and answers how it went", async () => {
    open();
    const { port, heard } = toolsEnd();
    // The press that opened the tool, on The Office's own page, no longer counts.
    vi.spyOn(performance, "now").mockReturnValue(performance.now() + 6_000);

    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    port.postMessage({ id: 1, openFile: "a.md" });
    await vi.waitFor(() =>
      expect(heard).toMatchObject([{ id: 1, refusal: { code: "wrong-call" } }]),
    );
    expect(openFile).not.toHaveBeenCalled();

    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    port.postMessage({ id: 2, openFile: 7 });
    port.postMessage({ id: 3, openFile: "reports/a.md" });
    await vi.waitFor(() => expect(heard).toHaveLength(2));
    expect(heard[1]).toEqual({ id: 3, answer: null });
    expect(openFile.mock.calls).toEqual([["reports/a.md"]]);
  });

  it("handles nothing more once it is closed", async () => {
    const held = heldAnswer<ShelfToolCallOutcome>();
    const makeCall = vi.fn<MakeCall>(() => held.promise);
    open(makeCall);
    const { port, heard } = toolsEnd();
    port.postMessage({ id: 1, call: {} });
    await vi.waitFor(() => expect(makeCall).toHaveBeenCalledOnce());

    channel?.close();
    held.resolve({ answer: "late" });
    port.postMessage({ id: 2, call: {} });
    channel?.tellChanged(null);
    channel?.tellEvent(EVENT);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(heard).toEqual([]);
    expect(makeCall).toHaveBeenCalledOnce();
  });

  it("gives a link to open on the user's press alone, and none of The Office's own", async () => {
    const makeCall = vi.fn<MakeCall>(async () => ({ answer: null }));
    open(makeCall);
    const { port, heard } = toolsEnd();
    const follow = async (...addresses: readonly string[]): Promise<void> => {
      for (const openLink of addresses) port.postMessage({ openLink });
      // Answered after them, as a port keeps its order.
      const answers = heard.length;
      port.postMessage({ id: 1, call: {} });
      await vi.waitFor(() => expect(heard).toHaveLength(answers + 1));
    };

    // The press that opened the tool, on The Office's own page, no longer counts.
    const now = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 6_000);

    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    await follow("https://example.com/");
    expect(pressed).not.toHaveBeenCalled();

    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    await follow(
      "javascript:alert(1)",
      "not an address",
      "/tools",
      `http://${window.location.hostname}:81/tools`,
      "http://localhost./",
      "http://2130706433/",
      "http://[::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://office.example/tool-pages/a-pass/index.html",
      "https://example.com/a",
    );
    expect(pressed.mock.calls).toEqual([[new URL("https://example.com/a")]]);

    // A press on The Office's own page is none in the tool.
    window.dispatchEvent(new Event("pointerdown"));
    now.mockReturnValue(performance.now() + 4_900);
    await follow("https://example.com/b");
    expect(pressed).toHaveBeenCalledOnce();
    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(pressed).toHaveBeenCalledOnce();
  });

  it("waits out a press on The Office's own page made while it waits, until it is closed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    open();
    const { port, heard } = toolsEnd();
    const follow = async (openLink: string): Promise<void> => {
      port.postMessage({ openLink });
      port.postMessage({ id: 1, call: {} });
      heard.length = 0;
      await vi.waitFor(() => expect(heard).toHaveLength(1));
    };

    await follow("https://example.com/a");
    await vi.advanceTimersByTimeAsync(3_000);
    window.dispatchEvent(new Event("pointerdown"));
    await vi.advanceTimersByTimeAsync(4_900);
    expect(pressed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(pressed).toHaveBeenCalledOnce();

    window.dispatchEvent(new Event("pointerdown"));
    await follow("https://example.com/b");
    channel?.close();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(pressed).toHaveBeenCalledOnce();
  });
});
