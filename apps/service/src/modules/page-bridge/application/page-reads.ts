import { Injectable } from "@nestjs/common";
import { PageBridgeRefused } from "../domain/page-bridge-refused.js";
import {
  asPageContent,
  cappedResultText,
  PAGE_RESULT_MAX_CHARACTERS,
} from "../domain/page-content.js";
import type { SharedTab } from "../domain/shared-tab.js";
import type { PageRequest } from "../ports/page-bridge-link.js";
import { PageAnswers } from "../ports/page-answers.js";
import { ReadThePageAuthority, Threads } from "../ports/threads.js";
import { PendingPageRequests } from "./pending-page-requests.js";
import { SharedTabs } from "./shared-tabs.js";

/** How long a tab has to answer a request, except a performance sample, which adds this to its own. */
export const PAGE_REQUEST_TIMEOUT_MS = 10_000;
const SAMPLE_TIMEOUT_MARGIN_MS = 5_000;
const DEFAULT_SAMPLE_SECONDS = 5;

/**
 * What the tools call to read the shared tab (spec 2.16). On every call, on the server, it checks
 * what the call's own words can't: that the person's Authority allows Read the page now, that the
 * calling session's Thread is the Thread the tab is shared with, and that the share's user is the
 * user the Thread belongs to. Then it asks the page, and caps and wraps the answer.
 */
@Injectable()
export class PageReads {
  constructor(
    private readonly tabs: SharedTabs,
    private readonly pending: PendingPageRequests,
    private readonly threads: Threads,
    private readonly authority: ReadThePageAuthority,
    private readonly answers: PageAnswers,
  ) {}

  /** The tabs shared with the session's Thread, for `list_shared_tabs`. */
  async tabsOf(sessionId: string): Promise<readonly SharedTab[]> {
    const { threadId, userId } = await this.allowed(sessionId);
    return this.tabs.sharesOf(threadId).filter((tab) => tab.userId === userId);
  }

  /** Asks the shared tab, `tabId` naming it when several are shared; answers the capped, wrapped text. */
  async read(sessionId: string, request: PageRequest, tabId?: string): Promise<string> {
    const { threadId, userId } = await this.allowed(sessionId);
    const tab = this.tabFor(threadId, userId, tabId);
    if (this.tabs.linkOf(tab.id) === undefined) throw PageBridgeRefused.tabNotConnected();
    const answer = await this.pending.ask(
      tab.id,
      (requestId) => {
        const link = this.tabs.linkOf(tab.id);
        if (link === undefined) throw PageBridgeRefused.tabNotConnected();
        link.sendRequest(requestId, request);
      },
      timeoutOf(request),
      this.threads.stopSignalOf(sessionId),
    );
    return asPageContent(
      cappedResultText(this.checked(request.kind, answer), PAGE_RESULT_MAX_CHARACTERS),
    );
  }

  /** The session's Thread and the user it belongs to, once the person's Authority allows reading. */
  private async allowed(sessionId: string): Promise<{ threadId: string; userId: string }> {
    const roleKey = await this.threads.personInSession(sessionId);
    if (roleKey === undefined || !(await this.authority.allows(roleKey))) {
      throw PageBridgeRefused.notAllowed();
    }
    const threadId = await this.threads.inSession(sessionId);
    if (threadId === undefined) throw PageBridgeRefused.notShared();
    const userId = await this.threads.belongsTo(threadId);
    if (userId === undefined) throw PageBridgeRefused.notTheUsersThread();
    return { threadId, userId };
  }

  /** The answer when it is what the kind says; the page is untrusted, so anything else is refused. */
  private checked(kind: string, answer: unknown): unknown {
    const checked = this.answers.checked(kind, answer);
    if (checked === undefined) throw PageBridgeRefused.unreadableAnswer();
    return checked;
  }

  /** The tab named, or the Thread's only one; either shared by the user the Thread belongs to. */
  private tabFor(threadId: string, userId: string, tabId: string | undefined): SharedTab {
    if (tabId !== undefined) {
      const named = this.tabs.find(tabId);
      if (!named) throw PageBridgeRefused.notShared();
      if (named.thread.id !== threadId) throw PageBridgeRefused.wrongThread();
      if (named.userId !== userId) throw PageBridgeRefused.notTheUsersThread();
      return named;
    }
    const shared = this.tabs.sharesOf(threadId);
    if (shared.length === 0) throw PageBridgeRefused.notShared();
    const [only, ...others] = shared.filter((tab) => tab.userId === userId);
    if (only === undefined) throw PageBridgeRefused.notTheUsersThread();
    if (others.length > 0) throw PageBridgeRefused.severalTabs();
    return only;
  }
}

function timeoutOf(request: PageRequest): number {
  if (request.kind !== "page-performance") return PAGE_REQUEST_TIMEOUT_MS;
  const { seconds: asked } = request.params;
  const seconds = typeof asked === "number" ? asked : DEFAULT_SAMPLE_SECONDS;
  return seconds * 1000 + SAMPLE_TIMEOUT_MARGIN_MS;
}
