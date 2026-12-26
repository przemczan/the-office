import { queryOptions } from "@tanstack/react-query";
import {
  removedShelfToolListSchema,
  shelfToolCallResponseSchema,
  shelfToolDataSchema,
  shelfToolDataWebEventSchema,
  shelfToolFileListSchema,
  shelfToolFileSchema,
  shelfToolListSchema,
  shelfToolPagePassSchema,
  shelfToolSchema,
  type SetShelfToolAccess,
  type ShelfTool,
  type ShelfToolCallRequest,
  type ShelfToolCallResponse,
  type ShelfToolDataWebEvent,
  type ShelfToolLook,
  type ShelfToolPagePass,
  type ShelfToolWebEvent,
} from "@the-office/contracts";
import {
  deleteFromApi,
  getFileFromApi,
  getFromApi,
  sendToApi,
  sendToApiWithNoAnswer,
  type DownloadedFile,
} from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";

/** Every read of the Tool shelf that a change to a tool makes stale. */
export const SHELF_TOOLS = ["shelf-tools"] as const;
/** A tool's saved data changed, on an open page of it or on its Data tab. */
export const SHELF_TOOL_DATA_CHANGED = "shelf-tool.data-changed" as const;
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
  /** How much the tool saved and the copies kept, never the values. */
  data: (toolId: string) =>
    queryOptions({
      queryKey: shelfToolDataKey(toolId),
      queryFn: ({ signal }) => getFromApi(`${toolPath(toolId)}/data`, shelfToolDataSchema, signal),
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

/** One access Off or Allowed, a user's alone to set, counting from the tool's next call. */
export function setShelfToolAccess(toolId: string, access: SetShelfToolAccess): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/access`, access, shelfToolSchema);
}

/** Puts an earlier version in use with a copy of the saved data, or with null the data as it is. */
export function startShelfToolVersionWithData(
  toolId: string,
  version: number,
  copyId: string | null,
): Promise<ShelfTool> {
  return sendToApi(
    "POST",
    `${toolPath(toolId)}/versions/${version}/use-with-data`,
    { copyId },
    shelfToolSchema,
  );
}

/** The saved values, or a copy's, as one JSON file. */
export function downloadShelfToolValues(
  toolId: string,
  copyId: string | null,
): Promise<DownloadedFile> {
  const from = copyId === null ? "data" : `data/copies/${encodeURIComponent(copyId)}`;
  return getFileFromApi(`${toolPath(toolId)}/${from}/values`);
}

export function clearShelfToolData(toolId: string): Promise<void> {
  return deleteFromApi(`${toolPath(toolId)}/data`);
}

export function bringBackShelfToolDataCopy(toolId: string, copyId: string): Promise<void> {
  const copy = `${toolPath(toolId)}/data/copies/${encodeURIComponent(copyId)}` as const;
  return sendToApiWithNoAnswer("POST", `${copy}/bring-back`, {});
}

/** Makes a call an open tool asked for, as the tool and version its page opened. */
export function callForShelfTool(
  toolId: string,
  request: ShelfToolCallRequest,
): Promise<ShelfToolCallResponse> {
  return sendToApi("POST", `${toolPath(toolId)}/calls`, request, shelfToolCallResponseSchema);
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
  Record<(ShelfToolWebEvent | ShelfToolDataWebEvent)["type"], EventInvalidations[string]>
> = {
  "shelf-tool.changed": () => [SHELF_TOOLS],
  // Its data alone, as a tool may save many times a minute.
  [SHELF_TOOL_DATA_CHANGED]: (event) => {
    const read = shelfToolDataWebEventSchema.safeParse(event);
    return [read.success ? shelfToolDataKey(read.data.toolId) : SHELF_TOOLS];
  },
};

function shelfToolDataKey(toolId: string) {
  return [...SHELF_TOOLS, "data", toolId] as const;
}

function toolPath(toolId: string): `/${string}` {
  return `/shelf-tools/${encodeURIComponent(toolId)}`;
}
