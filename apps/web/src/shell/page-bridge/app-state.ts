import type { QueryClient } from "@tanstack/react-query";
import type { readAppStateParamsSchema } from "@the-office/contracts";
import type { z } from "zod";
import { newestFirstPage } from "./paging.ts";
import { capped, safeJson } from "./redaction.ts";

type ReadParams = z.infer<typeof readAppStateParamsSchema>;

declare module "@tanstack/react-query" {
  interface Register {
    /** `private`: the page bridge never tells of the query, as with an element's `data-private`. */
    queryMeta: { readonly private?: boolean };
  }
}

const DATA_CHARACTERS = 8000;

/**
 * `read-app-state`: the TanStack Query cache's keys, oldest update first by sequence, with status,
 * update time and observer count. Data comes only for the one key asked for, cut to a size. A
 * private query is left out, and asked for by its key reads as one the cache doesn't have.
 */
export function readAppState(queryClient: QueryClient, { queryKey, limit, before }: ReadParams) {
  const queries = queryClient
    .getQueryCache()
    .getAll()
    .filter(({ meta }) => meta?.private !== true)
    .map((query) => ({ query, key: capped(JSON.stringify(query.queryKey), 500) }))
    .toSorted(
      (a, b) =>
        a.query.state.dataUpdatedAt - b.query.state.dataUpdatedAt || a.key.localeCompare(b.key),
    );
  const entries = queries.map(({ query, key }, sequence) => ({
    sequence,
    key,
    status: query.state.status,
    fetchStatus: query.state.fetchStatus,
    updatedAt:
      query.state.dataUpdatedAt > 0 ? new Date(query.state.dataUpdatedAt).toISOString() : null,
    observers: query.getObserversCount(),
  }));
  const page = newestFirstPage(entries, { limit, before }, 12_000);
  if (queryKey === undefined) return page;
  const found = queries.find(({ key }) => key === queryKey);
  return {
    ...page,
    data: found === undefined ? null : safeJson(found.query.state.data, DATA_CHARACTERS),
  };
}
