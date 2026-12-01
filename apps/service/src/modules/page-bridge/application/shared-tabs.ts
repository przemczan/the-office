import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnModuleInit,
} from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { SignedInRequests, type SignedIn } from "../../../platform/http/signed-in-requests.js";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import { PageScriptAllowance } from "../../../platform/web-app/page-script-allowance.js";
import { PageBridgeRefused, SharedTabNotFound } from "../domain/page-bridge-refused.js";
import { SharedTabEnded, SharedTabStarted } from "../domain/shared-tab-events.js";
import {
  endedReason,
  SHARED_TAB_RECONNECT_MS,
  type SharedTab,
  type SharedTabAccess,
  type SharedTabEndedWhy,
} from "../domain/shared-tab.js";
import type { PageBridgeLink, PageMessage } from "../ports/page-bridge-link.js";
import { Threads } from "../ports/threads.js";
import { PendingPageRequests } from "./pending-page-requests.js";

/** A share and what only the service knows of it: its socket, and its reconnect window. */
interface Kept {
  tab: SharedTab;
  link: PageBridgeLink | undefined;
  reconnectWait: Wait | undefined;
}

/**
 * The shared tabs (spec 2.16), in memory: the service stopping ends them all, as nothing keeps them. A share
 * belongs to one user's signed-in device and one Thread. Its socket may close and come back within
 * `SHARED_TAB_RECONNECT_MS` (a reload, a network drop) without ending it; past that, or on the
 * user's stop, a sign-out or the tab's end, it ends and a request in flight fails.
 */
@Injectable()
export class SharedTabs
  extends PageScriptAllowance
  implements OnModuleInit, BeforeApplicationShutdown
{
  private readonly logger = new Logger(SharedTabs.name);
  private readonly kept = new Map<string, Kept>();

  constructor(
    private readonly threads: Threads,
    private readonly pending: PendingPageRequests,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    private readonly signedInRequests: SignedInRequests,
  ) {
    super();
  }

  onModuleInit(): void {
    this.signedInRequests.onSignedOut((signedInDeviceIds) => {
      for (const { tab } of this.kept.values()) {
        if (!signedInDeviceIds.includes(tab.signedInDeviceId)) continue;
        void this.end(tab.id, "signed-out").catch((error: unknown) => {
          this.logger.warn(`The shared tab ${tab.id} didn't end cleanly as it signed out.`, error);
        });
      }
    });
  }

  /** Nothing keeps a share past the service, so each ends now, its Thread told and its tab too. */
  async beforeApplicationShutdown(): Promise<void> {
    await Promise.all([...this.kept.keys()].map((id) => this.end(id, "service-stopped")));
  }

  /** Shares the user's tab with a Thread: a person's chat, or their Thread on a Task. */
  async start(
    by: SignedIn,
    given: { threadId: string; access: SharedTabAccess; route?: string | undefined },
  ): Promise<SharedTab> {
    const thread = await this.threads.shareable(given.threadId);
    if (!thread) throw PageBridgeRefused.noSuchThread();
    const tab: SharedTab = {
      id: randomUUID(),
      userId: by.userId,
      userName: by.name,
      signedInDeviceId: by.signedInDeviceId,
      thread: { id: thread.id, kind: thread.kind, title: thread.title, path: thread.path },
      access: given.access,
      startedAt: this.schedule.now(),
      route: given.route ?? null,
      pageTitle: null,
      state: "reconnecting",
    };
    this.kept.set(tab.id, { tab, link: undefined, reconnectWait: undefined });
    this.waitForReconnect(tab.id);
    await this.events.publish(
      new SharedTabStarted(tab.id, by.userId, by.name, thread.id, tab.route, tab.access),
    );
    return tab;
  }

  /** The user stops sharing: their own shares only. */
  async stop(id: string, by: SignedIn): Promise<void> {
    const kept = this.kept.get(id);
    if (kept?.tab.userId !== by.userId) throw new SharedTabNotFound(id);
    await this.end(id, "stopped");
  }

  /** The user's own shares, newest first. */
  listOf(userId: string): readonly SharedTab[] {
    return [...this.kept.values()]
      .map(({ tab }) => tab)
      .filter((tab) => tab.userId === userId)
      .toSorted((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }

  /** The shares of a Thread, newest first. */
  sharesOf(threadId: string): readonly SharedTab[] {
    return [...this.kept.values()]
      .map(({ tab }) => tab)
      .filter((tab) => tab.thread.id === threadId)
      .toSorted((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }

  /** Whether any share has operate access, open or within its reconnect window. */
  anyDeviceAllowed(): boolean {
    return this.kept.size > 0 && [...this.kept.values()].some(({ tab }) => operatesTheTab(tab));
  }

  /**
   * Whether the device has a share with operate access, open or within its reconnect window: its tab
   * reloads with a policy that allows script then. A share that ended is no longer kept.
   */
  allowsEvalOn(signedInDeviceId: string): boolean {
    return [...this.kept.values()].some(
      ({ tab }) => tab.signedInDeviceId === signedInDeviceId && operatesTheTab(tab),
    );
  }

  find(id: string): SharedTab | undefined {
    return this.kept.get(id)?.tab;
  }

  /**
   * A socket opened for a share: kept when it is the same user on the same signed-in device, and it
   * takes over from an older socket that is still open. Any other socket is closed as ended.
   */
  attach(id: string, link: PageBridgeLink, signedIn: SignedIn): void {
    const kept = this.kept.get(id);
    if (
      !kept ||
      kept.tab.userId !== signedIn.userId ||
      kept.tab.signedInDeviceId !== signedIn.signedInDeviceId
    ) {
      link.closeAsEnded("There is no such shared tab.");
      return;
    }
    kept.reconnectWait?.cancel();
    kept.reconnectWait = undefined;
    const older = kept.link;
    kept.link = link;
    kept.tab = { ...kept.tab, state: "open" };
    if (older) {
      this.pending.rejectAll(id);
      older.closeAsTaken();
    }
    link.onMessage((message) => this.fromPage(id, link, message));
    link.onClosed(() => this.linkClosed(id, link));
  }

  /** The socket of a share while it is open; undefined within its reconnect window. */
  linkOf(id: string): PageBridgeLink | undefined {
    return this.kept.get(id)?.link;
  }

  private fromPage(id: string, link: PageBridgeLink, message: PageMessage): void {
    const kept = this.kept.get(id);
    if (kept?.link !== link) return;
    switch (message.type) {
      case "hello":
      case "pageChanged":
        kept.tab = { ...kept.tab, route: message.route, pageTitle: message.title };
        return;
      case "answer":
        this.pending.answer(id, message.requestId, {
          ...(message.result === undefined ? {} : { result: message.result }),
          ...(message.problem === undefined ? {} : { problem: message.problem }),
        });
        return;
    }
  }

  private linkClosed(id: string, link: PageBridgeLink): void {
    const kept = this.kept.get(id);
    if (kept?.link !== link) return;
    kept.link = undefined;
    kept.tab = { ...kept.tab, state: "reconnecting" };
    this.pending.rejectAll(id);
    this.waitForReconnect(id);
  }

  private waitForReconnect(id: string): void {
    const kept = this.kept.get(id);
    if (!kept) return;
    kept.reconnectWait?.cancel();
    const at = new Date(this.schedule.now().getTime() + SHARED_TAB_RECONNECT_MS);
    kept.reconnectWait = this.schedule.once(`shared-tab-${id}`, at, () =>
      this.kept.get(id)?.link === undefined ? this.end(id, "tab-closed") : Promise.resolve(),
    );
  }

  /** Settles once the Thread's line and the web's event are out. */
  private async end(id: string, why: SharedTabEndedWhy): Promise<void> {
    const kept = this.kept.get(id);
    if (!kept) return;
    this.kept.delete(id);
    kept.reconnectWait?.cancel();
    this.pending.rejectAll(id);
    kept.link?.closeAsEnded(endedReason(why));
    const { tab } = kept;
    await this.events.publish(new SharedTabEnded(tab.id, tab.userId, tab.thread.id, why));
  }
}

function operatesTheTab(tab: SharedTab): boolean {
  return tab.access === "read-and-write";
}
