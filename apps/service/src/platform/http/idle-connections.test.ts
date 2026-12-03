import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  HEADERS_TIMEOUT_MS,
  IDLE_CONNECTION_TIMEOUT_MS,
  keepIdleConnectionsOpen,
} from "./idle-connections.js";

describe("keepIdleConnectionsOpen", () => {
  let server: Server | undefined;

  afterEach(async () => {
    const closing = server;
    server = undefined;
    if (closing) {
      closing.closeAllConnections();
      await new Promise<void>((resolve) => closing.close(() => resolve()));
    }
  });

  it("sets the idle timeout and a headers timeout above it", () => {
    const plain = createServer();

    keepIdleConnectionsOpen(plain);

    expect(plain.keepAliveTimeout).toBe(IDLE_CONNECTION_TIMEOUT_MS);
    expect(plain.headersTimeout).toBe(HEADERS_TIMEOUT_MS);
    expect(plain.headersTimeout).toBeGreaterThan(plain.keepAliveTimeout);
  });

  it("answers a kept-alive request with its idle timeout and leaves the connection open", async () => {
    server = createServer((_request, response) => response.end("ok"));
    keepIdleConnectionsOpen(server);
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    const headers = await new Promise<Record<string, string | string[] | undefined>>(
      (resolve, reject) => {
        const outgoing = request({
          port,
          host: "127.0.0.1",
          agent: false,
          headers: { Connection: "keep-alive" },
        });
        outgoing.on("response", (incoming) => {
          incoming.resume();
          incoming.on("end", () => resolve(incoming.headers));
        });
        outgoing.on("error", reject);
        outgoing.end();
      },
    );

    expect(headers["keep-alive"]).toBe(`timeout=${IDLE_CONNECTION_TIMEOUT_MS / 1000}`);
    expect(headers.connection).toBe("keep-alive");
  });
});
