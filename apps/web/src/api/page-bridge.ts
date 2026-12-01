// The page bridge in the browser (spec 2.16): this tab shared with one Thread, so an Agent can read
// the page. The share is a record of the service (`/shared-tabs`); the tab keeps its id in session
// storage, so a reload attaches the same share, and opens a signed-in WebSocket the service sends
// its requests over. What answers a request is the shell's collectors, given here as `collect`.
import { queryOptions } from "@tanstack/react-query";
import {
  chatThreadPageSchema,
  taskThreadPageSchema,
  PAGE_BRIDGE_ENDED_CLOSE_CODE,
  PAGE_BRIDGE_TAKEN_CLOSE_CODE,
  SHARED_TABS_PATH,
  SHARED_TAB_RECONNECT_MS,
  pageBridgePath,
  sharedTabListSchema,
  sharedTabSchema,
  type PageBridgeClientMessage,
  type StartSharedTabRequest,
} from "@the-office/contracts";
import { deleteFromApi, getFromApi, sendToApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";

const SHARED_TABS = ["shared-tabs"] as const;
export const SHARED_TAB_STORAGE_KEY = "the-office.shared-tab";
/** Kept beside the share's id while its access is read and write. */
const SHARED_TAB_OPERATING_STORAGE_KEY = "the-office.shared-tab-operating";

export const sharedTabQueries = {
  /** The signed-in user's shared tabs, this one among them while it is shared. */
  list: () =>
    queryOptions({
      queryKey: SHARED_TABS,
      queryFn: ({ signal }) => getFromApi(SHARED_TABS_PATH, sharedTabListSchema, signal),
    }),
};

export const SHARED_TAB_CHANGED = "shared-tab.changed";

export const sharedTabEventInvalidations: EventInvalidations = {
  [SHARED_TAB_CHANGED]: () => [SHARED_TABS],
};

// --- This tab's share, kept in session storage --------------------------------------------------

const listeners = new Set<() => void>();

function storage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** The id of the share this tab holds, or undefined. */
export function thisTabsShareId(): string | undefined {
  return storage()?.getItem(SHARED_TAB_STORAGE_KEY) ?? undefined;
}

function rememberShare(id: string | undefined, operating = false): void {
  if (id === undefined) {
    storage()?.removeItem(SHARED_TAB_STORAGE_KEY);
    storage()?.removeItem(SHARED_TAB_OPERATING_STORAGE_KEY);
  } else {
    storage()?.setItem(SHARED_TAB_STORAGE_KEY, id);
    if (operating) storage()?.setItem(SHARED_TAB_OPERATING_STORAGE_KEY, "true");
  }
  for (const listener of listeners) listener();
}

/**
 * Whether the share this tab holds has operate access, so the page was loaded for it and is loaded
 * again once the share ends. Read before the share is forgotten.
 */
function holdsOperateShare(): boolean {
  return storage()?.getItem(SHARED_TAB_OPERATING_STORAGE_KEY) === "true";
}

/** The page's script policy follows the share, and only a load sets it: so the tab loads again. */
function reloadThisTab(): void {
  window.location.reload();
}

/** For `useSyncExternalStore`: hears this tab's share starting and ending. */
export function subscribeToThisTabsShare(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Shares this tab with the Thread; the tab then opens its socket (`PageBridgeConnection`). */
export async function shareThisTab(request: StartSharedTabRequest): Promise<void> {
  const share = await sendToApi("POST", SHARED_TABS_PATH, request, sharedTabSchema);
  const operating = share.access === "read-and-write";
  rememberShare(share.id, operating);
  // The tab reloads with the policy that allows script and attaches to its share again (spec 2.16).
  if (operating) reloadThisTab();
}

/** Ends this tab's share. */
export async function stopSharingThisTab(): Promise<void> {
  const id = thisTabsShareId();
  if (id === undefined) return;
  const operating = holdsOperateShare();
  rememberShare(undefined);
  await deleteFromApi(`/shared-tabs/${encodeURIComponent(id)}`);
  if (operating) reloadThisTab();
}

/** The share is over as far as this tab can tell: forget it. */
export function forgetThisTabsShare(): void {
  const operating = holdsOperateShare();
  rememberShare(undefined);
  if (operating) reloadThisTab();
}

// --- The socket ---------------------------------------------------------------------------------

export interface PageBridgeOptions {
  readonly sharedTabId: string;
  /** Where the page is now, as the hello and each change say. */
  readonly describePage: () => { readonly route: string; readonly title: string };
  /** The result for a request, as the page's collector gives it; throws the words of a problem. */
  readonly collect: (request: unknown) => Promise<unknown>;
  /** The share ended, another tab took it over, or it couldn't be kept: this tab forgets it. */
  readonly onEnded: () => void;
  readonly openWebSocket?: (url: string) => WebSocket;
  readonly reconnectWindowMs?: number;
}

const RETRY_DELAYS_MS = [500, 1000, 2000, 4000, 8000];

/**
 * This tab's end of a share: says hello, tells the service where the page goes and answers each
 * request. After a drop it opens the socket again for up to 30 seconds, as long as the service
 * keeps the share; an ended or unknown share, one another tab took over, or a drop that outlasts
 * that, ends it here.
 */
export class PageBridgeConnection {
  private socket: WebSocket | undefined;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private droppedAt: number | undefined;
  private attempts = 0;

  constructor(private readonly options: PageBridgeOptions) {}

  start(): void {
    this.stopped = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  /** The route or the title changed. */
  pageChanged(): void {
    const { route, title } = this.options.describePage();
    this.send({ type: "pageChanged", route, title });
  }

  private open(): void {
    const { sharedTabId, openWebSocket } = this.options;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${location.host}${pageBridgePath(sharedTabId)}`;
    const socket = (openWebSocket ?? ((address) => new WebSocket(address)))(url);
    this.socket = socket;
    socket.addEventListener("open", () => {
      this.attempts = 0;
      this.droppedAt = undefined;
      const { route, title } = this.options.describePage();
      this.send({
        type: "hello",
        route,
        title,
        viewport: { width: window.innerWidth, height: window.innerHeight },
      });
    });
    socket.addEventListener("message", (event: MessageEvent<unknown>) => {
      void this.received(event.data);
    });
    socket.addEventListener("close", (event) => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      if (this.stopped) return;
      // Taken over: another tab holds the share now, such as a duplicate of this one, which copied
      // its session storage. Taking it back would have the two take it from each other for ever.
      if (
        event.code === PAGE_BRIDGE_ENDED_CLOSE_CODE ||
        event.code === PAGE_BRIDGE_TAKEN_CLOSE_CODE
      )
        this.end();
      else this.retry();
    });
  }

  private retry(): void {
    const now = Date.now();
    this.droppedAt ??= now;
    if (now - this.droppedAt >= (this.options.reconnectWindowMs ?? SHARED_TAB_RECONNECT_MS)) {
      this.end();
      return;
    }
    const delay = RETRY_DELAYS_MS[Math.min(this.attempts, RETRY_DELAYS_MS.length - 1)]!;
    this.attempts += 1;
    this.retryTimer = setTimeout(() => this.open(), delay);
  }

  private end(): void {
    this.stopped = true;
    this.options.onEnded();
  }

  private send(message: PageBridgeClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private async received(data: unknown): Promise<void> {
    let message: unknown;
    try {
      message = JSON.parse(String(data));
    } catch {
      return;
    }
    if (typeof message !== "object" || message === null) return;
    const { type, requestId, request, state } = message as Record<string, unknown>;
    if (type === "shareState") {
      if (state === "ended") this.end();
      return;
    }
    if (type !== "request" || typeof requestId !== "string") return;
    try {
      const result = await this.options.collect(request);
      this.send({ type: "answer", requestId, result });
    } catch (error) {
      const problem = error instanceof Error ? error.message : "The page couldn't answer.";
      this.send({ type: "answer", requestId, problem });
    }
  }
}

// --- The Threads a tab can be shared with -------------------------------------------------------

/** A person's chat Thread or their Thread on a Task, as the picker lists it. */
export interface ShareableThread {
  readonly id: string;
  readonly kind: "chat" | "task";
  readonly roleKey: string;
  /** Undefined before the Thread's first message. */
  readonly title: string | undefined;
  /** The Task's title, for a Thread on a Task. */
  readonly taskTitle: string | undefined;
  readonly lastMovedAt: string;
}

export const sharedTabThreadQueries = {
  /**
   * The newest page of each person's chat and of their Threads on Tasks, newest moved first; a
   * Consultation isn't offered. Under the shared tabs' key.
   */
  shareable: (roleKeys: readonly string[]) =>
    queryOptions({
      queryKey: [...SHARED_TABS, "threads", roleKeys],
      queryFn: async ({ signal }): Promise<readonly ShareableThread[]> => {
        const perRole = await Promise.all(
          roleKeys.map(async (roleKey) => {
            const role = encodeURIComponent(roleKey);
            const [chat, tasks] = await Promise.all([
              getFromApi(`/chats/${role}/threads`, chatThreadPageSchema, signal),
              getFromApi(`/roles/${role}/task-threads`, taskThreadPageSchema, signal),
            ]);
            return [
              ...chat.rows
                .filter((thread) => thread.consultation === null)
                .map((thread): ShareableThread => ({
                  id: thread.id,
                  kind: "chat",
                  roleKey,
                  title: thread.title ?? undefined,
                  taskTitle: undefined,
                  lastMovedAt: thread.lastMovedAt ?? thread.startedAt,
                })),
              ...tasks.rows
                .filter((thread) => thread.consultation === null)
                .map((thread): ShareableThread => ({
                  id: thread.id,
                  kind: "task",
                  roleKey,
                  title: thread.title ?? undefined,
                  taskTitle: thread.task.title,
                  lastMovedAt: thread.lastMovedAt ?? thread.startedAt,
                })),
            ];
          }),
        );
        return perRole.flat().toSorted((a, b) => b.lastMovedAt.localeCompare(a.lastMovedAt));
      },
    }),
};
