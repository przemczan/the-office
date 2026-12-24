import { queryOptions, useQueryClient } from "@tanstack/react-query";
import {
  serverListSchema,
  serverSchema,
  type Server,
  type ServerGiven,
  type ServerList,
  type ServerWebEvent,
} from "@the-office/contracts";
import { deleteFromApi, getFromApi, sendToApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { INSTALLED_APPS } from "./installed-apps.ts";

const SERVERS = ["servers"] as const;

export const serverQueries = {
  list: () =>
    queryOptions({
      queryKey: SERVERS,
      queryFn: ({ signal }) => getFromApi("/servers", serverListSchema, signal),
    }),
};

// Adding, changing and testing answer once the connection test ends, which can take 10 seconds.

export function addServer(given: ServerGiven): Promise<Server> {
  return sendToApi("POST", "/servers", given, serverSchema);
}

/** A new address or port forgets the confirmed host key. */
export function changeServer(id: string, given: ServerGiven): Promise<Server> {
  return sendToApi("PUT", serverPath(id), given, serverSchema);
}

export function removeServer(id: string): Promise<void> {
  return deleteFromApi(serverPath(id));
}

/** Trusts the host key that waits, by the fingerprint the user compared. */
export function confirmServerHostKey(id: string, fingerprint: string): Promise<Server> {
  return sendToApi(
    "POST",
    `${serverPath(id)}/host-key-confirmation`,
    { fingerprint },
    serverSchema,
  );
}

export function testServerConnection(id: string): Promise<Server> {
  return sendToApi("POST", `${serverPath(id)}/connection-test`, {}, serverSchema);
}

/** Tests again each Server whose last connection test is too old; answers every Server. */
export function testStaleServerConnections(): Promise<ServerList> {
  return sendToApi("POST", "/servers/connection-tests", {}, serverListSchema);
}

/** Shows a Server as the service just answered it, then reads the list and the apps on it again. */
export function useTakeAnsweredServer(): (answered: Server) => Promise<void> {
  const queryClient = useQueryClient();
  return async (answered) => {
    queryClient.setQueryData(serverQueries.list().queryKey, (servers) =>
      servers?.map((server) => (server.id === answered.id ? answered : server)),
    );
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SERVERS }),
      queryClient.invalidateQueries({ queryKey: INSTALLED_APPS }),
    ]);
  };
}

/** An Installed app shows its Server's name and state, so a Server's events reach the apps too. */
export const serverEventInvalidations: Readonly<
  Record<ServerWebEvent["type"], EventInvalidations[string]>
> = {
  "server.added": () => [SERVERS, INSTALLED_APPS],
  "server.changed": () => [SERVERS, INSTALLED_APPS],
  "server.removed": () => [SERVERS, INSTALLED_APPS],
};

function serverPath(id: string): `/${string}` {
  return `/servers/${encodeURIComponent(id)}`;
}
