import {
  QueryClient,
  QueryClientProvider,
  queryOptions,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import type { WebEvent } from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { getFromApi, sendToApi } from "./api-client.ts";
import { FakeWebSocket } from "./event-stream-provider.fixtures.tsx";
import { EventStreamProvider, useConnectedEventStream } from "./event-stream-provider.tsx";
import { RECONNECT_DELAYS_MS } from "./event-stream.ts";
import { READS_WAIT_AT_MOST_MS, ReadGate, throughReadGate } from "./read-gate.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LAMP_CHANGED: WebEvent = { type: "lamp.changed", occurredAt: "2026-12-30T09:00:00.000Z" };
/** How long the service takes to answer, its answer being what held as the request came. */
const ANSWERS_AFTER_MS = 40;

/** One query for each address under /api. */
const read = (name: string) =>
  queryOptions({
    queryKey: [name],
    queryFn: ({ signal }) => getFromApi(`/${name}`, z.string(), signal),
  });

let lamp: string;
let requests: string[];
let aborted: string[];
let sockets: FakeWebSocket[];
let queryClient: QueryClient;
let page: HTMLElement;
let root: Root | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  lamp = "off";
  requests = [];
  aborted = [];
  sockets = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>((input, init) => {
      const request = `${init?.method ?? "GET"} ${String(input)}`;
      requests.push(request);
      const answer = Response.json(lamp);
      return new Promise((resolve, reject) => {
        const answering = setTimeout(() => resolve(answer), ANSWERS_AFTER_MS);
        init?.signal?.addEventListener("abort", () => {
          clearTimeout(answering);
          aborted.push(request);
          reject(init.signal?.reason);
        });
      });
    }),
  );
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  page = document.createElement("div");
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  queryClient.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function open(children: ReactNode): void {
  const readGate = new ReadGate();
  throughReadGate(queryClient, readGate);
  act(() => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <EventStreamProvider
          invalidations={{ "lamp.changed": () => [["lamp"]] }}
          cacheUpdates={{}}
          onSignedOut={() => undefined}
          readGate={readGate}
          openWebSocket={() => {
            const socket = new FakeWebSocket();
            sockets.push(socket);
            return socket as unknown as WebSocket;
          }}
        >
          {children}
        </EventStreamProvider>
      </QueryClientProvider>,
    );
  });
}

async function pass(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Until what is on its way has been answered and is shown. */
const answered = (): Promise<void> => pass(ANSWERS_AFTER_MS + 5);

function press(button: string): void {
  act(() => page.querySelector<HTMLButtonElement>(`#${button}`)?.click());
}

async function socketDoes(does: (socket: FakeWebSocket) => void): Promise<void> {
  const socket = sockets.at(-1);
  if (socket === undefined) throw new Error("No WebSocket was opened.");
  await act(async () => {
    does(socket);
    await vi.advanceTimersByTimeAsync(0);
  });
}

const sent = (name: string): number =>
  requests.filter((request) => request === `GET /api/${name}`).length;

/**
 * As the root layout does: connects once the account has answered, and shows the page once
 * First-run setup, read before the connecting starts, has too.
 */
function SignedInPage({ children }: { readonly children: ReactNode }): ReactNode {
  const [signedIn, setSignedIn] = useState(true);
  const account = useQuery({ ...read("account"), enabled: signedIn, staleTime: Infinity });
  const connected = signedIn && account.data !== undefined;
  const setup = useQuery({ ...read("setup"), enabled: connected, staleTime: Infinity });
  useConnectedEventStream(connected);
  return (
    <>
      <button id="sign-in-or-out" onClick={() => setSignedIn(!signedIn)} />
      {connected && !setup.isPending && children}
    </>
  );
}

function Shows({ name }: { readonly name: string }): ReactNode {
  const { data, isPending, fetchStatus } = useQuery(read(name));
  return <p id={name}>{isPending ? `loading, ${fetchStatus}` : data}</p>;
}

const shown = (name: string): string | null | undefined =>
  page.querySelector(`#${name}`)?.textContent;

/** The page shown, its reads held, its WebSocket connecting. */
async function openSignedIn(children: ReactNode = <Shows name="lamp" />): Promise<void> {
  open(<SignedInPage>{children}</SignedInPage>);
  await answered();
  expect(sockets).toHaveLength(1);
  await answered();
}

function Chosen(): ReactNode {
  const [name, setName] = useState("lamp");
  return (
    <>
      <button id="to-desk" onClick={() => setName("desk")} />
      <Shows key={name} name={name} />
    </>
  );
}

function Changing(): ReactNode {
  const change = useMutation({
    mutationFn: () => sendToApi("POST", "/lamp", {}, z.string()),
  });
  return (
    <>
      <button id="change" onClick={() => change.mutate()} />
      <Shows name="lamp" />
    </>
  );
}

function Hideable(): ReactNode {
  const [isShown, setShown] = useState(true);
  return (
    <>
      <button id="hide" onClick={() => setShown(false)} />
      {isShown && <Shows name="lamp" />}
    </>
  );
}

describe("a page opening", () => {
  it("reads once subscribed, each address once, and only what it read before connecting again", async () => {
    await openSignedIn(
      <>
        <Shows name="lamp" />
        <Shows name="desk" />
        <Shows name="lamp" />
      </>,
    );
    await pass(READS_WAIT_AT_MOST_MS - 2 * ANSWERS_AFTER_MS);
    expect(requests).toEqual(["GET /api/account", "GET /api/setup"]);
    expect(shown("lamp")).toBe("loading, fetching");

    await socketDoes((socket) => socket.subscribe());
    await pass(10 * READS_WAIT_AT_MOST_MS);

    expect(requests.toSorted()).toEqual([
      "GET /api/account",
      "GET /api/account",
      "GET /api/desk",
      "GET /api/lamp",
      "GET /api/setup",
      "GET /api/setup",
    ]);
    expect(aborted).toEqual([]);
    expect(shown("lamp")).toBe("off");
  });

  it("reads what changed while it waited", async () => {
    await openSignedIn();
    lamp = "on";
    await socketDoes((socket) => socket.subscribe());
    await answered();

    expect(shown("lamp")).toBe("on");
    expect(sent("lamp")).toBe(1);
  });

  it("loses no event that comes while its first read is on its way", async () => {
    await openSignedIn();
    await socketDoes((socket) => socket.subscribe());
    expect(sent("lamp")).toBe(1);
    lamp = "on";
    await socketDoes((socket) => socket.receive({ type: "event", event: LAMP_CHANGED }));

    await answered();
    await answered();

    expect(shown("lamp")).toBe("on");
    expect(sent("lamp")).toBe(2);
    expect(aborted).toEqual([]);
  });

  it("reads after the limit without the subscription, and once more when it comes", async () => {
    await openSignedIn();
    await pass(READS_WAIT_AT_MOST_MS);
    await answered();
    expect(shown("lamp")).toBe("off");
    expect(sent("lamp")).toBe(1);

    lamp = "on";
    await socketDoes((socket) => socket.subscribe());
    await pass(10 * READS_WAIT_AT_MOST_MS);

    expect(shown("lamp")).toBe("on");
    expect(sent("lamp")).toBe(2);
  });

  it("reads again what was on its way as the subscription came late, showing its answer meanwhile", async () => {
    await openSignedIn();
    // Just past the limit, which counts from the connecting: First-run setup was read since.
    await pass(READS_WAIT_AT_MOST_MS - ANSWERS_AFTER_MS + 10);
    expect(sent("lamp")).toBe(1);
    lamp = "on";
    await socketDoes((socket) => socket.subscribe());

    await answered();
    expect(shown("lamp")).toBe("off");
    await answered();

    expect(shown("lamp")).toBe("on");
    expect(sent("lamp")).toBe(2);
    expect(aborted).toEqual([]);
  });

  it("reads at once when the connection fails, and again once a later one subscribes", async () => {
    await openSignedIn();
    await socketDoes((socket) => socket.lose());
    expect(sent("lamp")).toBe(1);

    await pass(RECONNECT_DELAYS_MS[0]);
    expect(sockets).toHaveLength(2);
    await socketDoes((socket) => socket.subscribe());
    await answered();

    expect(sent("lamp")).toBe(2);
  });

  it("reads again what the cache held from before", async () => {
    queryClient.setQueryData(["lamp"], "from before");
    await openSignedIn(null);
    await socketDoes((socket) => socket.subscribe());

    expect(queryClient.getQueryState(["lamp"])?.isInvalidated).toBe(true);
  });
});

describe("once a page has opened", () => {
  it("reads everything again on a reconnect, holding nothing", async () => {
    await openSignedIn(<Chosen />);
    await socketDoes((socket) => socket.subscribe());
    await answered();
    expect(sent("lamp")).toBe(1);

    await socketDoes((socket) => socket.lose());
    await pass(RECONNECT_DELAYS_MS[0]);
    press("to-desk");
    await pass(0);
    expect(sent("desk")).toBe(1);
    await answered();

    const accountReads = sent("account");
    await socketDoes((socket) => socket.subscribe());
    await answered();
    expect(sent("desk")).toBe(2);
    expect(sent("account")).toBe(accountReads + 1);
  });

  it("waits again only after signing out and in", async () => {
    await openSignedIn();
    await socketDoes((socket) => socket.subscribe());
    await answered();

    press("sign-in-or-out");
    press("sign-in-or-out");
    await pass(0);
    void queryClient.fetchQuery(read("desk"));
    await pass(0);
    expect(sockets).toHaveLength(2);
    expect(sent("desk")).toBe(0);

    await socketDoes((socket) => socket.subscribe());
    await answered();
    expect(sent("desk")).toBe(1);
  });
});

describe("what doesn't wait", () => {
  it("reads at once where no stream connects", async () => {
    open(<Shows name="lamp" />);
    await pass(0);

    expect(sockets).toHaveLength(0);
    expect(sent("lamp")).toBe(1);
  });

  it("sends a change at once while the reads are held", async () => {
    await openSignedIn(<Changing />);
    press("change");
    await pass(0);

    expect(requests).toEqual(["GET /api/account", "GET /api/setup", "POST /api/lamp"]);
  });
});

it("never sends a held read whose part has gone", async () => {
  await openSignedIn(<Hideable />);
  press("hide");
  await socketDoes((socket) => socket.subscribe());
  await pass(READS_WAIT_AT_MOST_MS);

  expect(sent("lamp")).toBe(0);
  expect(queryClient.getQueryState(["lamp"])?.fetchStatus ?? "idle").toBe("idle");
});
