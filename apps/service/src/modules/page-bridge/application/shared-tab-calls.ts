import { PageBridgeRefused } from "../domain/page-bridge-refused.js";
import {
  asPageContent,
  cappedResultText,
  PAGE_RESULT_MAX_CHARACTERS,
} from "../domain/page-content.js";
import type { SharedTab } from "../domain/shared-tab.js";
import type { PageRequest } from "../ports/page-bridge-link.js";
import { PageAnswers } from "../ports/page-answers.js";
import { Threads } from "../ports/threads.js";
import { PendingPageRequests } from "./pending-page-requests.js";
import { SharedTabs } from "./shared-tabs.js";

/** How long a tab has to answer a request, except a performance sample or a script, which add a margin to their own. */
export const PAGE_REQUEST_TIMEOUT_MS = 10_000;

/**
 * What a tool's call to the shared tab does the same for reading and operating (spec 2.16): the
 * session's Thread and user, the tab it names, one request asked of the page, and its answer checked,
 * capped and wrapped. What each call checks of the person's Authority is the subclass's.
 */
export abstract class SharedTabCalls {
  constructor(
    protected readonly tabs: SharedTabs,
    private readonly pending: PendingPageRequests,
    protected readonly threads: Threads,
    private readonly answers: PageAnswers,
  ) {}

  /** The session's Thread and the user it belongs to, once `authorityAllows` says the person may. */
  protected async allowed(
    sessionId: string,
    authorityAllows: (roleKey: string) => Promise<boolean>,
    refusal: () => PageBridgeRefused,
  ): Promise<{ threadId: string; userId: string }> {
    const roleKey = await this.threads.personInSession(sessionId);
    if (roleKey === undefined || !(await authorityAllows(roleKey))) throw refusal();
    const threadId = await this.threads.inSession(sessionId);
    if (threadId === undefined) throw PageBridgeRefused.notShared();
    const userId = await this.threads.belongsTo(threadId);
    if (userId === undefined) throw PageBridgeRefused.notTheUsersThread();
    return { threadId, userId };
  }

  /** Asks `tab`'s page, and answers the capped, wrapped text. */
  protected async ask(
    sessionId: string,
    tab: SharedTab,
    request: PageRequest,
    timeoutMs: number,
  ): Promise<string> {
    if (this.tabs.linkOf(tab.id) === undefined) throw PageBridgeRefused.tabNotConnected();
    const answer = await this.pending.ask(
      tab.id,
      (requestId) => {
        const link = this.tabs.linkOf(tab.id);
        if (link === undefined) throw PageBridgeRefused.tabNotConnected();
        link.sendRequest(requestId, request);
      },
      timeoutMs,
      this.threads.stopSignalOf(sessionId),
    );
    return asPageContent(
      cappedResultText(this.checked(request.kind, answer), PAGE_RESULT_MAX_CHARACTERS),
    );
  }

  /** The answer when it is what the kind says; the page is untrusted, so anything else is refused. */
  private checked(kind: string, answer: unknown): unknown {
    const checked = this.answers.checked(kind, answer);
    if (checked === undefined) throw PageBridgeRefused.unreadableAnswer();
    return checked;
  }

  /** The tab named, or the Thread's only one; either shared by the user the Thread belongs to. */
  protected tabFor(threadId: string, userId: string, tabId: string | undefined): SharedTab {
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
