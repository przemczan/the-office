import { useQuery } from "@tanstack/react-query";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import type { Account, FirstRunSetup } from "@the-office/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { getFromApi } from "./api/api-client.ts";
import { FakeWebSocket } from "./api/event-stream-provider.fixtures.tsx";
import { READS_WAIT_AT_MOST_MS } from "./api/read-gate.ts";
import { App } from "./app.tsx";
import { router as officeRouter, type OfficeRouter } from "./router.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The shell itself is the shell's tests'; here it reads one thing, as each of its parts does.
vi.mock("./shell/shell.tsx", () => ({ Shell: ShellReading }));

function ShellReading() {
  const { data } = useQuery({
    queryKey: ["lamp"],
    queryFn: ({ signal }) => getFromApi("/lamp", z.string(), signal),
  });
  return <p>The lamp is {data ?? "unknown"}</p>;
}

const ADA: Account = {
  id: "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  name: "Ada",
  email: "ada@x.io",
  appearance: { palette: null, density: null },
  authenticator: { state: "off" },
};

let root: Root | undefined;
let sockets: FakeWebSocket[];
let requests: string[];

async function pass(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function opened(basics: FirstRunSetup["basics"]): Promise<HTMLElement> {
  vi.useFakeTimers();
  sockets = [];
  requests = [];
  const answers: Record<string, unknown> = {
    "/api/account": ADA,
    "/api/first-run-setup": { basics },
    "/api/health": { database: "up", testInstance: false },
    "/api/lamp": "lit",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) => {
      const path = String(input);
      requests.push(path);
      return path in answers
        ? Response.json(answers[path])
        : Response.json({ message: "Not here." }, { status: 404 });
    }),
  );
  const router: OfficeRouter = createRouter({
    routeTree: officeRouter.routeTree,
    history: createMemoryHistory({ initialEntries: [basics === "open" ? "/setup" : "/now"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    root = createRoot(page);
    root.render(
      <App
        router={router}
        openWebSocket={() => {
          const socket = new FakeWebSocket();
          sockets.push(socket);
          return socket as unknown as WebSocket;
        }}
      />,
    );
    await vi.advanceTimersByTimeAsync(50);
  });
  await pass(50);
  return page;
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

it("shows the shell before the event stream is subscribed, its reads sent once it is", async () => {
  const page = await opened("closed");
  expect(page.textContent).toContain("The lamp is unknown");
  expect(sockets).toHaveLength(1);
  expect(requests.toSorted()).toEqual(["/api/account", "/api/first-run-setup", "/api/health"]);

  act(() => sockets[0]?.subscribe());
  await pass(2 * READS_WAIT_AT_MOST_MS);

  expect(page.textContent).toContain("The lamp is lit");
  // What was read before the subscription is read again, and nothing else.
  expect(requests.toSorted()).toEqual([
    "/api/account",
    "/api/account",
    "/api/first-run-setup",
    "/api/first-run-setup",
    "/api/health",
    "/api/health",
    "/api/lamp",
  ]);
});

it("holds no read of First-run setup's page", async () => {
  await opened("open");

  expect(sockets).toHaveLength(1);
  expect(requests).toContain("/api/settings/engines");
});
