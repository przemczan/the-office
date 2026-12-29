import { queryOptions } from "@tanstack/react-query";
import {
  CHANGE_SHARED_CACHE_ACTION,
  CLEAR_SHARED_CACHE_ACTION,
  FILL_SHARED_CACHE_ACTION,
  projectSharedCacheSchema,
  sharedCacheWebEventSchema,
  type ProjectSharedCache,
  type SharedCacheSetting,
  type SharedCacheWebEvent,
} from "@the-office/contracts";
import { callOfficeAction, getFromApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";

/** Apart from the Projects' key, since a fill changes it and nothing else of the Project. */
const SHARED_CACHES = ["shared-caches"] as const;

/** A Project's Shared cache: how it is filled, what it holds, its fill and why the last one failed. */
export const sharedCacheQuery = (projectId: string) =>
  queryOptions({
    queryKey: [...SHARED_CACHES, projectId],
    queryFn: ({ signal }) =>
      getFromApi(
        `/projects/${encodeURIComponent(projectId)}/shared-cache`,
        projectSharedCacheSchema,
        signal,
      ),
  });

export function changeSharedCache(
  projectId: string,
  setting: SharedCacheSetting,
): Promise<SharedCacheSetting> {
  return callOfficeAction(CHANGE_SHARED_CACHE_ACTION, { projectId, ...setting });
}

export function fillSharedCache(projectId: string): Promise<ProjectSharedCache> {
  return callOfficeAction(FILL_SHARED_CACHE_ACTION, { projectId });
}

export function clearSharedCache(projectId: string): Promise<ProjectSharedCache> {
  return callOfficeAction(CLEAR_SHARED_CACHE_ACTION, { projectId });
}

export const sharedCacheEventInvalidations: Readonly<
  Record<SharedCacheWebEvent["type"], EventInvalidations[string]>
> = {
  // An event this page can't read, as after an Office update, has every Shared cache read again.
  "shared-cache.changed": (event) => {
    const changed = sharedCacheWebEventSchema.safeParse(event);
    return [changed.success ? [...SHARED_CACHES, changed.data.projectId] : SHARED_CACHES];
  },
};
