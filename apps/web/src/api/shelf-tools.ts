import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import {
  removedShelfToolListSchema,
  shelfToolCallOutcomeSchema,
  shelfToolCallResponseSchema,
  shelfToolDataSchema,
  shelfToolDataWebEventSchema,
  shelfToolFileToOpenSchema,
  shelfToolFileListSchema,
  shelfToolFileSchema,
  shelfToolFilesSchema,
  shelfToolListSchema,
  shelfToolPagePassSchema,
  shelfToolPeopleSchema,
  shelfToolRecordSchema,
  shelfToolRecordWebEventSchema,
  shelfToolRefusedSitesSchema,
  shelfToolRequestListSchema,
  shelfToolRunSchema,
  shelfToolSchema,
  shelfToolsReadingAppSchema,
  shelfToolTokensTodaySchema,
  type AnswerShelfToolCreate,
  type AnswerShelfToolQuestion,
  type AnswerShelfToolWorkChange,
  type GiveShelfToolAccess,
  type SetShelfToolInstalledApps,
  type SetShelfToolPeople,
  type SetShelfToolProjects,
  type SetShelfToolSchedule,
  type SetShelfToolSecret,
  type SetShelfToolSites,
  type SetShelfToolTokenLimit,
  type UseReviewedShelfToolVersion,
  type ShelfTool,
  type ShelfToolCallOutcome,
  type ShelfToolCallRequest,
  type ShelfToolCallResponse,
  type ShelfToolDataWebEvent,
  type ShelfToolEventWebEvent,
  type ShelfToolFileToOpen,
  type ShelfToolFiles,
  type ShelfToolLook,
  type ShelfToolPagePass,
  type ShelfToolRecordWebEvent,
  type ShelfToolRequest,
  type ShelfToolWebEvent,
} from "@the-office/contracts";
import {
  deleteFromApi,
  deleteFromApiReturning,
  getFileFromApi,
  getFromApi,
  sendToApi,
  sendToApiWithNoAnswer,
  type DownloadedFile,
} from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { roleQueries } from "./people.ts";

/** Every read of the Tool shelf that a change to a tool makes stale. */
export const SHELF_TOOLS = ["shelf-tools"] as const;
/** Every tool's own files, a Files card each. */
export const SHELF_TOOLS_OWN_FILES = [...SHELF_TOOLS, "own-files"] as const;
/** A tool's saved data changed, on an open page of it or on its Data tab. */
export const SHELF_TOOL_DATA_CHANGED = "shelf-tool.data-changed" as const;
/** The least wait before the day's use is read again as the day turns, as clocks differ. */
const DAY_TURNED_REFRESH_MS = 60_000;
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
  /** Its own folder in a Files space, and what keeps the tool from it. */
  ownFiles: (toolId: string) =>
    queryOptions({
      queryKey: [...SHELF_TOOLS_OWN_FILES, toolId],
      queryFn: ({ signal }) =>
        getFromApi(`${toolPath(toolId)}/files`, shelfToolFilesSchema, signal),
    }),
  /** What the tool did and what was refused it, newest first, a page at a time. */
  record: (toolId: string) =>
    infiniteQueryOptions({
      queryKey: shelfToolRecordKey(toolId),
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam, signal }) => {
        const after =
          pageParam === undefined ? "" : `?${new URLSearchParams({ after: pageParam })}`;
        return getFromApi(`${toolPath(toolId)}/record${after}`, shelfToolRecordSchema, signal);
      },
      getNextPageParam: ({ next }) => next ?? undefined,
    }),
  /** One background run whole: all its events, and what it logged. */
  run: (toolId: string, runId: string) =>
    queryOptions({
      queryKey: [...shelfToolRecordKey(toolId), "run", runId],
      queryFn: ({ signal }) =>
        getFromApi(
          `${toolPath(toolId)}/runs/${encodeURIComponent(runId)}`,
          shelfToolRunSchema,
          signal,
        ),
    }),
  /** What it asked first in the background that still waits for a user. */
  requests: (toolId: string) =>
    queryOptions({
      queryKey: [...shelfToolRecordKey(toolId), "requests"],
      queryFn: ({ signal }) =>
        getFromApi(`${toolPath(toolId)}/requests`, shelfToolRequestListSchema, signal),
    }),
  /** The sites refused in the last 7 days as the tool didn't name them. */
  refusedSites: (toolId: string) =>
    queryOptions({
      queryKey: [...shelfToolRecordKey(toolId), "refused-sites"],
      queryFn: ({ signal }) =>
        getFromApi(`${toolPath(toolId)}/refused-sites`, shelfToolRefusedSitesSchema, signal),
    }),
  /** The tokens it used of its day, and by what; read again as its record changes and as the day turns. */
  tokensToday: (toolId: string) =>
    queryOptions({
      queryKey: [...shelfToolRecordKey(toolId), "tokens-today"],
      queryFn: ({ signal }) =>
        getFromApi(`${toolPath(toolId)}/tokens-today`, shelfToolTokensTodaySchema, signal),
      refetchInterval: ({ state: { data } }) =>
        data !== undefined &&
        Math.max(DAY_TURNED_REFRESH_MS, Date.parse(data.resetsAt) - Date.now()),
    }),
  /** Who may be picked for a tool to ask: under the Roles, so a hire or a changed card refreshes it. */
  people: () =>
    queryOptions({
      queryKey: [...roleQueries.list().queryKey, "shelf-tools", "people"],
      queryFn: ({ signal }) => getFromApi("/shelf-tools-people", shelfToolPeopleSchema, signal),
    }),
  /** The tools that may read an Installed app, for the app's own page. */
  readingInstalledApp: (appId: string) =>
    queryOptions({
      queryKey: [...SHELF_TOOLS, "reading-installed-app", appId],
      queryFn: ({ signal }) =>
        getFromApi(
          `/installed-apps/${encodeURIComponent(appId)}/shelf-tools`,
          shelfToolsReadingAppSchema,
          signal,
        ),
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

/** Only a user starts a stopped background part again (spec §2.19, "When it is stopped"). */
export function startBackgroundAgain(toolId: string): Promise<ShelfTool> {
  return sendToApi("POST", `${toolPath(toolId)}/background/start-again`, {}, shelfToolSchema);
}

/** Gives one access, a user's alone to give, counting from the tool's next call. */
export function giveShelfToolAccess(
  toolId: string,
  access: GiveShelfToolAccess,
): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/access`, access, shelfToolSchema);
}

/** Picks the same Projects for each access named, none of them Off. */
export function setShelfToolProjects(
  toolId: string,
  projects: SetShelfToolProjects,
): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/projects`, projects, shelfToolSchema);
}

/** Picks the Installed apps of one access, which isn't Off. */
export function setShelfToolInstalledApps(
  toolId: string,
  picked: SetShelfToolInstalledApps,
): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/installed-apps`, picked, shelfToolSchema);
}

/** Picks the people one access may ask, which isn't Off. */
export function setShelfToolPeople(toolId: string, picked: SetShelfToolPeople): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/people`, picked, shelfToolSchema);
}

/** Sets the tokens it may use on an office day, today's included. */
export function setShelfToolTokenLimit(
  toolId: string,
  limit: SetShelfToolTokenLimit,
): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/token-limit`, limit, shelfToolSchema);
}

/** Allows a site or not, or allows the whole internet, a user's alone to choose, from the tool's next request on. */
export function setShelfToolSites(toolId: string, change: SetShelfToolSites): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/sites`, change, shelfToolSchema);
}

/** Keeps what the user typed for a secret, which The Office never sends back. */
export function setShelfToolSecret(toolId: string, secret: SetShelfToolSecret): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/secrets`, secret, shelfToolSchema);
}

/** Deletes a secret's value, so the tool's requests for it are refused until one is typed. */
export function removeShelfToolSecret(toolId: string, name: string): Promise<ShelfTool> {
  return deleteFromApiReturning(
    `${toolPath(toolId)}/secrets?${new URLSearchParams({ name })}`,
    shelfToolSchema,
  );
}

/** Sets the times it runs at, counted from now; whether it runs at them is its access. */
export function setShelfToolSchedule(
  toolId: string,
  schedule: SetShelfToolSchedule,
): Promise<ShelfTool> {
  return sendToApi("PUT", `${toolPath(toolId)}/schedule`, schedule, shelfToolSchema);
}

/** Puts a version in use as the user chose on its review. */
export function startReviewedShelfToolVersion(
  toolId: string,
  version: number,
  review: UseReviewedShelfToolVersion,
): Promise<ShelfTool> {
  return sendToApi(
    "POST",
    `${toolPath(toolId)}/versions/${version}/use-reviewed`,
    review,
    shelfToolSchema,
  );
}

/** Leaves the version that waits in the list, unused. */
export function keepShelfToolVersionUnused(toolId: string, version: number): Promise<ShelfTool> {
  return sendToApi(
    "POST",
    `${toolPath(toolId)}/versions/${version}/keep-unused`,
    {},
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

/** Makes a tool whose folder is gone a new, empty one, only as a user asks. */
export function makeShelfToolFolder(toolId: string): Promise<ShelfToolFiles> {
  return sendToApi("POST", `${toolPath(toolId)}/folder`, {}, shelfToolFilesSchema);
}

/** Which file of its Files space a path in the tool's own folder is, or why it doesn't open. */
export function readShelfToolFileToOpen(
  toolId: string,
  path: string,
): Promise<ShelfToolFileToOpen> {
  return getFromApi(
    `${toolPath(toolId)}/files/entry?${new URLSearchParams({ path })}`,
    shelfToolFileToOpenSchema,
  );
}

/** Makes a call an open tool asked for, as the tool and version its page opened. */
export function callForShelfTool(
  toolId: string,
  request: ShelfToolCallRequest,
): Promise<ShelfToolCallResponse> {
  return sendToApi("POST", `${toolPath(toolId)}/calls`, request, shelfToolCallResponseSchema);
}

/**
 * Answers what the tool asked first, a create, a question or a change of work, a user's alone to
 * answer, and gives what the tool's waiting call hears. It outlives the page, as leaving the page
 * declines what still waits.
 */
export function answerShelfToolRequest(
  toolId: string,
  { id, content }: ShelfToolRequest,
  allow: boolean,
): Promise<ShelfToolCallOutcome> {
  if (content.record === "question") {
    const answer: AnswerShelfToolQuestion = { ask: allow };
    return sendAnswer(`${toolPath(toolId)}/questions/${encodeURIComponent(id)}/answer`, answer);
  }
  if (content.record === "change" || content.record === "drop" || content.record === "start") {
    const answer: AnswerShelfToolWorkChange = { allow };
    return sendAnswer(`${toolPath(toolId)}/work-changes/${encodeURIComponent(id)}/answer`, answer);
  }
  const answer: AnswerShelfToolCreate = { create: allow };
  return sendAnswer(`${toolPath(toolId)}/creates/${encodeURIComponent(id)}/answer`, answer);
}

function sendAnswer(path: `/${string}`, answer: object): Promise<ShelfToolCallOutcome> {
  return sendToApi("POST", path, answer, shelfToolCallOutcomeSchema, undefined, {
    keepalive: true,
  });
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
  Record<
    (
      ShelfToolWebEvent | ShelfToolDataWebEvent | ShelfToolEventWebEvent | ShelfToolRecordWebEvent
    )["type"],
    EventInvalidations[string]
  >
> = {
  "shelf-tool.changed": () => [SHELF_TOOLS],
  // Its data alone, as a tool may save many times a minute.
  [SHELF_TOOL_DATA_CHANGED]: (event) => {
    const read = shelfToolDataWebEventSchema.safeParse(event);
    return [read.success ? shelfToolDataKey(read.data.toolId) : SHELF_TOOLS];
  },
  // Handed to the open tool alone; what happened has the web's own events for the web's reads.
  "shelf-tool.event": () => [],
  "shelf-tool.record-changed": (event) => {
    const read = shelfToolRecordWebEventSchema.safeParse(event);
    return [read.success ? shelfToolRecordKey(read.data.toolId) : SHELF_TOOLS];
  },
};

function shelfToolDataKey(toolId: string) {
  return [...SHELF_TOOLS, "data", toolId] as const;
}

/** The key of all read again as the record changes: runs, requests, refused sites and tokens too. */
function shelfToolRecordKey(toolId: string) {
  return [...SHELF_TOOLS, "record", toolId] as const;
}

function toolPath(toolId: string): `/${string}` {
  return `/shelf-tools/${encodeURIComponent(toolId)}`;
}
