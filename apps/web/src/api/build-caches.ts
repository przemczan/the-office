import { queryOptions } from "@tanstack/react-query";
import { projectBuildCacheSchema, type ProjectBuildCache } from "@the-office/contracts";
import { getFromApi, sendToApi } from "./api-client.ts";

const buildCachePath = (projectId: string): `/${string}` =>
  `/projects/${encodeURIComponent(projectId)}/build-cache`;

/**
 * A Project's build cache volume. Neither an event nor coming back to the window has it read again,
 * as each read runs a container.
 */
export const buildCacheQuery = (projectId: string) =>
  queryOptions({
    queryKey: ["build-caches", projectId],
    queryFn: ({ signal }) => getFromApi(buildCachePath(projectId), projectBuildCacheSchema, signal),
    refetchOnWindowFocus: false,
  });

/** Removes the volume, the Android debug signing key with it. */
export function clearBuildCache(projectId: string): Promise<ProjectBuildCache> {
  return sendToApi("POST", `${buildCachePath(projectId)}/clear`, {}, projectBuildCacheSchema);
}
