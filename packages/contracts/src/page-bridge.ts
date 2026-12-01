import { z } from "zod";
import { API_PATH } from "./api.js";

/**
 * The page bridge (spec 2.16): the user shares one open tab of the web app with one Thread, and the
 * person in that Thread reads what the page really does. The page opens a signed-in WebSocket at
 * `pageBridgePath` for its share; the service sends it one request at a time and the page answers.
 */

/** The pattern the service registers a shared tab's socket under. */
export const PAGE_BRIDGE_PATH_PATTERN = `${API_PATH}/page-bridge/:sharedTabId`;

export function pageBridgePath(sharedTabId: string): string {
  return `${API_PATH}/page-bridge/${encodeURIComponent(sharedTabId)}`;
}

/** The close code of a socket for a share that isn't there, or isn't this signed-in device's. */
export const PAGE_BRIDGE_ENDED_CLOSE_CODE = 4410;
/** The close code of a second socket for a share that has one open. */
export const PAGE_BRIDGE_TAKEN_CLOSE_CODE = 4409;

/** How long a share is kept after its socket closed, so a reload or a network drop doesn't end it. */
export const SHARED_TAB_RECONNECT_MS = 30_000;
/** The most characters one tool result holds. */
export const PAGE_RESULT_MAX_CHARACTERS = 20_000;
/** The longest a `page-performance` sample runs, in seconds. */
export const PAGE_PERFORMANCE_MAX_SECONDS = 10;
/** How long a `page-performance` sample runs when the request gives no `seconds`. */
export const PAGE_PERFORMANCE_DEFAULT_SECONDS = 5;
/** The console entries the page keeps, newest last. */
export const CONSOLE_BUFFER_ENTRIES = 200;

/** The longest a `run-script` request runs, in seconds. */
export const RUN_SCRIPT_MAX_SECONDS = 10;
/** How long a `run-script` request runs when it gives no `timeoutSeconds`. */
export const RUN_SCRIPT_DEFAULT_SECONDS = RUN_SCRIPT_MAX_SECONDS;

/** The Office tools of the group Read the page, by name. */
export const LIST_SHARED_TABS_TOOL = "list_shared_tabs";
export const READ_PAGE_TOOL = "read_page";
export const READ_CONSOLE_TOOL = "read_console";
export const READ_NETWORK_TOOL = "read_network";
export const PAGE_PERFORMANCE_TOOL = "page_performance";
export const READ_APP_STATE_TOOL = "read_app_state";
export const READ_THE_PAGE_TOOLS = [
  LIST_SHARED_TABS_TOOL,
  READ_PAGE_TOOL,
  READ_CONSOLE_TOOL,
  READ_NETWORK_TOOL,
  PAGE_PERFORMANCE_TOOL,
  READ_APP_STATE_TOOL,
] as const;

/** The Office tools of the group Operate the page, by name. */
export const CLICK_TOOL = "click";
export const TYPE_TEXT_TOOL = "type_text";
export const PRESS_KEYS_TOOL = "press_keys";
export const SCROLL_TOOL = "scroll";
export const GO_TO_ROUTE_TOOL = "go_to_route";
export const RUN_SCRIPT_TOOL = "run_script";
export const OPERATE_THE_PAGE_TOOLS = [
  CLICK_TOOL,
  TYPE_TEXT_TOOL,
  PRESS_KEYS_TOOL,
  SCROLL_TOOL,
  GO_TO_ROUTE_TOOL,
  RUN_SCRIPT_TOOL,
] as const;

// --- Requests the service sends and the page answers --------------------------------------------

const listParams = {
  limit: z.number().int().min(1).max(200).optional(),
  /** Entries older than this `sequence` only, from a result's `nextBefore`. */
  before: z.number().int().min(0).optional(),
};

export const readPageParamsSchema = z.object({
  /** The element to outline; the page's body when left out. */
  selector: z.string().min(1).max(500).optional(),
  maxDepth: z.number().int().min(1).max(8).optional(),
  maxNodes: z.number().int().min(1).max(400).optional(),
});
export const readConsoleParamsSchema = z.object({
  ...listParams,
  level: z.enum(["error", "warn", "info", "log", "debug"]).optional(),
});
export const readNetworkParamsSchema = z.object({ ...listParams });
export const pagePerformanceParamsSchema = z.object({
  seconds: z.number().int().min(1).max(PAGE_PERFORMANCE_MAX_SECONDS).optional(),
});
export const readAppStateParamsSchema = z.object({
  ...listParams,
  /** The key (as `read_app_state` lists it) whose cached data to read. */
  queryKey: z.string().min(1).max(500).optional(),
});

const targetSelector = z.string().min(1).max(500);

export const clickParamsSchema = z.object({
  selector: targetSelector,
  /** Picks, among the matches, the one whose text holds this. */
  text: z.string().min(1).max(200).optional(),
});
export const typeTextParamsSchema = z.object({
  selector: targetSelector,
  text: z.string().max(5_000),
  clearFirst: z.boolean().optional(),
});
export const pressKeysParamsSchema = z.object({
  /** One key or a combination, such as `Enter` or `Control+k`. */
  keys: z.string().min(1).max(100),
  /** The element to press them on; the focused one when left out. */
  selector: targetSelector.optional(),
});
/** Needs `by` or `intoView` (with a `selector`): the page's scroll operator answers a problem otherwise. */
export const scrollParamsSchema = z.object({
  /** The element to scroll, or to bring into view; the page when left out. */
  selector: targetSelector.optional(),
  by: z.object({ x: z.number().optional(), y: z.number().optional() }).optional(),
  intoView: z.boolean().optional(),
});
export const goToRouteParamsSchema = z.object({
  /** An app path such as `/work`, with an optional query and hash; never another origin. */
  path: z.string().min(1).max(500),
});
export const runScriptParamsSchema = z.object({
  /** A function body that may `await` and `return` a value. */
  script: z.string().min(1).max(20_000),
  timeoutSeconds: z.number().int().min(1).max(RUN_SCRIPT_MAX_SECONDS).optional(),
});

/**
 * A request, by kind. A kind is added here with its params and result schemas below, and the
 * page's collector for it; nothing else changes.
 */
export const pageRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("read-page"), params: readPageParamsSchema }),
  z.object({ kind: z.literal("read-console"), params: readConsoleParamsSchema }),
  z.object({ kind: z.literal("read-network"), params: readNetworkParamsSchema }),
  z.object({ kind: z.literal("page-performance"), params: pagePerformanceParamsSchema }),
  z.object({ kind: z.literal("read-app-state"), params: readAppStateParamsSchema }),
  z.object({ kind: z.literal("click"), params: clickParamsSchema }),
  z.object({ kind: z.literal("type-text"), params: typeTextParamsSchema }),
  z.object({ kind: z.literal("press-keys"), params: pressKeysParamsSchema }),
  z.object({ kind: z.literal("scroll"), params: scrollParamsSchema }),
  z.object({ kind: z.literal("go-to-route"), params: goToRouteParamsSchema }),
  z.object({ kind: z.literal("run-script"), params: runScriptParamsSchema }),
]);
export type PageRequest = z.infer<typeof pageRequestSchema>;
export type PageRequestKind = PageRequest["kind"];

// --- Results the page answers with --------------------------------------------------------------

/** A list read newest first, `limit` at most; `nextBefore` goes into the next call's `before`. */
function pageOf<Item extends z.ZodType>(item: Item) {
  return z.object({
    items: z.array(item),
    /** How many older entries there are beyond these. */
    remaining: z.number().int().min(0),
    nextBefore: z.number().int().min(0).nullable(),
  });
}

export const consoleEntrySchema = z.object({
  sequence: z.number().int().min(0),
  level: z.enum(["error", "warn", "info", "log", "debug", "uncaught-error", "unhandled-rejection"]),
  at: z.iso.datetime(),
  message: z.string(),
});
export type ConsoleEntry = z.infer<typeof consoleEntrySchema>;

export const networkEntrySchema = z.object({
  sequence: z.number().int().min(0),
  /** The URL with its query string's values cut short. */
  url: z.string(),
  initiatorType: z.string(),
  /** The HTTP status; 0 when the browser doesn't say (a cross-origin response without it). */
  status: z.number().int().min(0),
  startedAtMs: z.number(),
  durationMs: z.number(),
  transferSize: z.number(),
});
export type NetworkEntry = z.infer<typeof networkEntrySchema>;

export interface OutlineNode {
  tag: string;
  id?: string;
  classes?: string[];
  role?: string;
  name?: string;
  text?: string;
  /** More children than the outline shows, cut by the node or depth limit. */
  cutChildren?: number;
  children?: OutlineNode[];
}
export const outlineNodeSchema: z.ZodType<OutlineNode> = z.lazy(() =>
  z.object({
    tag: z.string(),
    id: z.string().optional(),
    classes: z.array(z.string()).optional(),
    role: z.string().optional(),
    name: z.string().optional(),
    text: z.string().optional(),
    cutChildren: z.number().int().optional(),
    children: z.array(outlineNodeSchema).optional(),
  }),
);

export const readPageResultSchema = z.object({
  route: z.string(),
  title: z.string(),
  focus: z.string().nullable(),
  /** Why there is no outline, such as a selector that matched nothing. */
  note: z.string().optional(),
  outline: outlineNodeSchema.nullable(),
});

export const readConsoleResultSchema = pageOf(consoleEntrySchema);
export const readNetworkResultSchema = pageOf(networkEntrySchema);

const scriptSchema = z.object({
  sourceUrl: z.string(),
  functionName: z.string(),
  invoker: z.string(),
  durationMs: z.number(),
});

export const pagePerformanceResultSchema = z.object({
  sampledMs: z.number(),
  longTasks: z.object({ count: z.number().int(), totalMs: z.number() }),
  /** Undefined where the browser has no Long Animation Frames. */
  longAnimationFrames: z
    .object({
      count: z.number().int(),
      totalMs: z.number(),
      top: z.array(
        z.object({
          startedAtMs: z.number(),
          durationMs: z.number(),
          blockingMs: z.number(),
          scripts: z.array(scriptSchema),
        }),
      ),
    })
    .nullable(),
  frameRate: z.object({
    frames: z.number().int(),
    averageFps: z.number(),
    histogram: z.array(z.object({ label: z.string(), frames: z.number().int() })),
  }),
  animations: z.object({
    count: z.number().int(),
    top: z.array(z.object({ target: z.string(), count: z.number().int() })),
  }),
  memory: z
    .object({
      usedJsHeapMegabytes: z.number(),
      totalJsHeapMegabytes: z.number(),
      jsHeapLimitMegabytes: z.number(),
    })
    .nullable(),
  domNodeCount: z.number().int(),
});

export const appStateQuerySchema = z.object({
  sequence: z.number().int().min(0),
  key: z.string(),
  status: z.string(),
  fetchStatus: z.string(),
  updatedAt: z.iso.datetime().nullable(),
  observers: z.number().int().min(0),
});
export const readAppStateResultSchema = pageOf(appStateQuerySchema).extend({
  /** The data of the given `queryKey`, as JSON cut to a size; undefined when no key was given. */
  data: z.string().nullable().optional(),
});

/** What an operator did, in words, with the element it acted on. */
const elementSummarySchema = z.object({
  tag: z.string(),
  role: z.string().optional(),
  name: z.string().optional(),
});
export const clickResultSchema = z.object({
  clicked: elementSummarySchema,
  /** How many elements matched the selector (and text). */
  matched: z.number().int().min(1),
});
/** The text typed is never echoed back. */
export const typeTextResultSchema = z.object({
  typedInto: elementSummarySchema,
  characters: z.number().int().min(0),
});
export const pressKeysResultSchema = z.object({ pressedOn: elementSummarySchema });
export const scrollResultSchema = z.object({
  scrolled: z.string(),
  scrollPosition: z.object({ x: z.number(), y: z.number() }),
});
export const goToRouteResultSchema = z.object({ route: z.string(), title: z.string() });
export const runScriptResultSchema = z.object({
  /** The returned value as JSON text, cut to a size; "undefined" when nothing was returned. */
  value: z.string(),
  cut: z.boolean(),
});

/** The result schema of each request kind, the one the service checks an answer against. */
export const PAGE_RESULT_SCHEMAS = {
  "read-page": readPageResultSchema,
  "read-console": readConsoleResultSchema,
  "read-network": readNetworkResultSchema,
  "page-performance": pagePerformanceResultSchema,
  "read-app-state": readAppStateResultSchema,
  click: clickResultSchema,
  "type-text": typeTextResultSchema,
  "press-keys": pressKeysResultSchema,
  scroll: scrollResultSchema,
  "go-to-route": goToRouteResultSchema,
  "run-script": runScriptResultSchema,
} as const satisfies Record<PageRequestKind, z.ZodType>;

// --- The socket's messages ----------------------------------------------------------------------

export const pageHelloSchema = z.object({
  type: z.literal("hello"),
  route: z.string(),
  title: z.string(),
  viewport: z.object({ width: z.number(), height: z.number() }),
});

/** What the page sends: who it is, where it went, and the answer to a request. */
export const pageBridgeClientMessageSchema = z.discriminatedUnion("type", [
  pageHelloSchema,
  z.object({ type: z.literal("pageChanged"), route: z.string(), title: z.string() }),
  z.object({
    type: z.literal("answer"),
    requestId: z.uuid(),
    result: z.unknown().optional(),
    /** The words an Agent reads when the page can't answer. */
    problem: z.string().optional(),
  }),
]);
export type PageBridgeClientMessage = z.infer<typeof pageBridgeClientMessageSchema>;

/** What the service sends: a request to answer, or that the share ended. */
export const pageBridgeServerMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("request"),
    requestId: z.uuid(),
    request: pageRequestSchema,
  }),
  z.object({
    type: z.literal("shareState"),
    state: z.enum(["shared", "ended"]),
    /** Why it ended, in words for the user. */
    reason: z.string().optional(),
  }),
]);
export type PageBridgeServerMessage = z.infer<typeof pageBridgeServerMessageSchema>;

// --- The HTTP API -------------------------------------------------------------------------------

export const SHARED_TABS_PATH = "/shared-tabs";
export function sharedTabPath(id: string): string {
  return `${SHARED_TABS_PATH}/${encodeURIComponent(id)}`;
}

export const sharedTabAccessSchema = z.enum(["read", "read-and-write"]);
export type SharedTabAccess = z.infer<typeof sharedTabAccessSchema>;

export const sharedTabSchema = z.object({
  id: z.uuid(),
  thread: z.object({
    id: z.uuid(),
    kind: z.enum(["chat", "task"]),
    title: z.string(),
    /** The page that opens the Thread. */
    path: z.string(),
  }),
  access: sharedTabAccessSchema,
  startedAt: z.iso.datetime(),
  /** The page the tab is on; null until it said hello. */
  route: z.string().nullable(),
  pageTitle: z.string().nullable(),
  state: z.enum(["open", "reconnecting"]),
});
export type SharedTab = z.infer<typeof sharedTabSchema>;

/** POST /shared-tabs: Share this tab with a Thread; answers the share. `access` is `read` or `read-and-write` (operate access). */
export const startSharedTabRequestSchema = z.object({
  threadId: z.uuid(),
  access: sharedTabAccessSchema.default("read"),
  /** The page the tab is on, for the Thread's line. */
  route: z.string().max(500).optional(),
});
export type StartSharedTabRequest = z.input<typeof startSharedTabRequestSchema>;

export const sharedTabListSchema = z.object({ sharedTabs: z.array(sharedTabSchema) });

/** Sent to the user whose share changed, so every tab of theirs shows the badge as it is. */
export const sharedTabWebEventSchema = z.object({
  type: z.literal("shared-tab.changed"),
  occurredAt: z.iso.datetime(),
  sharedTabId: z.uuid(),
  userId: z.string(),
  state: z.enum(["started", "ended"]),
});
export type SharedTabWebEvent = z.infer<typeof sharedTabWebEventSchema>;
