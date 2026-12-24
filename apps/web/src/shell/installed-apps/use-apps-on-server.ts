import { useQuery } from "@tanstack/react-query";
import type { ServerInstalledApp } from "@the-office/contracts";
import { installedAppQueries } from "../../api/installed-apps.ts";

/** Every Project's apps on the Server; undefined until they are read. */
export function useAppsOnServer(
  serverId: string | undefined,
): readonly ServerInstalledApp[] | undefined {
  return useQuery(installedAppQueries.everywhere()).data?.filter(
    ({ server }) => server.id === serverId,
  );
}

/** Whether an app on the Server has Full access to it. */
export function useHasFullAccess(serverId: string): boolean {
  return useAppsOnServer(serverId)?.some(({ fullAccess }) => fullAccess === "on") ?? false;
}
