import { queryOptions } from "@tanstack/react-query";
import {
  removedShelfToolListSchema,
  shelfToolFileListSchema,
  shelfToolFileSchema,
  shelfToolListSchema,
  shelfToolPagePassSchema,
  shelfToolSchema,
  type ShelfTool,
  type ShelfToolLook,
  type ShelfToolPagePass,
  type ShelfToolWebEvent,
} from "@the-office/contracts";
import { deleteFromApi, getFromApi, sendToApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";

/** Every read of the Tool shelf that a change to a tool makes stale. */
export const SHELF_TOOLS = ["shelf-tools"] as const;
/** A version never changes, so its files are kept apart from what a change makes stale. */
const SHELF_TOOL_FILES = ["shelf-tool-files"] as const;

export const shelfToolQueries = {
  list: () =>
    queryOptions({
      queryKey: [...SHELF_TOOLS, "on-shelf"],
      queryFn: ({ signal }) => getFromApi("/shelf-tools", shelfToolListSchema, signal),
    }),
  one: (toolId: string) =>
    queryOptions({
      queryKey: [...SHELF_TOOLS, "one", toolId],
      queryFn: ({ signal }) => getFromApi(toolPath(toolId), shelfToolSchema, signal),
    }),
  removed: () =>
    queryOptions({
      queryKey: [...SHELF_TOOLS, "removed"],
      queryFn: ({ signal }) =>
        getFromApi("/removed-shelf-tools", removedShelfToolListSchema, signal),
    }),
  files: (toolId: string, version: number) =>
    queryOptions({
      queryKey: [...SHELF_TOOL_FILES, toolId, version],
      queryFn: ({ signal }) =>
        getFromApi(
          `${toolPath(toolId)}/versions/${version}/files`,
          shelfToolFileListSchema,
          signal,
        ),
      staleTime: Infinity,
    }),
  file: (toolId: string, version: number, path: string) =>
    queryOptions({
      queryKey: [...SHELF_TOOL_FILES, toolId, version, path],
      queryFn: ({ signal }) =>
        getFromApi(
          `${toolPath(toolId)}/versions/${version}/file?${new URLSearchParams({ path })}`,
          shelfToolFileSchema,
          signal,
        ),
      staleTime: Infinity,
    }),
};

/** Only a user switches a tool on, so it is no Office action (spec §2.19, "Who gives access"). */
export function switchOnShelfTool(toolId: string): Promise<ShelfTool> {
  return sendToApi("POST", `${toolPath(toolId)}/switch-on`, {}, shelfToolSchema);
}

export function deleteShelfToolForGood(toolId: string): Promise<void> {
  return deleteFromApi(`/removed-shelf-tools/${encodeURIComponent(toolId)}`);
}

/** Asks for the page pass a tool's frame opens its files with. */
export function openShelfToolPage(toolId: string, look: ShelfToolLook): Promise<ShelfToolPagePass> {
  return sendToApi("POST", `${toolPath(toolId)}/page-passes`, look, shelfToolPagePassSchema);
}

/** Ends a page pass, also as the browser tab goes: the request outlives the page that sent it. */
export function closeShelfToolPage(toolId: string, pass: string): Promise<void> {
  return deleteFromApi(`${toolPath(toolId)}/page-passes/${encodeURIComponent(pass)}`, {
    keepalive: true,
  });
}

export const shelfToolEventInvalidations: Readonly<
  Record<ShelfToolWebEvent["type"], EventInvalidations[string]>
> = {
  "shelf-tool.changed": () => [SHELF_TOOLS],
};

function toolPath(toolId: string): `/${string}` {
  return `/shelf-tools/${encodeURIComponent(toolId)}`;
}
