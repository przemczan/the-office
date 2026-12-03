import type { Server } from "node:http";

/**
 * Above every common reverse proxy's idle timeout (nginx 60 s, Traefik 90 s, Caddy 2 min), so the proxy
 * always closes an idle connection first.
 */
export const IDLE_CONNECTION_TIMEOUT_MS = 130_000;

/** A little above the idle timeout, as Node advises; under Node's default `requestTimeout` of 300 s. */
export const HEADERS_TIMEOUT_MS = 135_000;

/**
 * Node closes an idle connection after 5 s by default. A proxy that reuses one at that moment has its request
 * reset and answers 502 Bad Gateway.
 */
export function keepIdleConnectionsOpen(server: Server): void {
  server.keepAliveTimeout = IDLE_CONNECTION_TIMEOUT_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
}
