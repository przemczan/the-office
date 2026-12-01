import { Injectable } from "@nestjs/common";
import { PageBridgeRefused } from "../domain/page-bridge-refused.js";
import type { SharedTab } from "../domain/shared-tab.js";
import type { PageRequest } from "../ports/page-bridge-link.js";
import { PageAnswers } from "../ports/page-answers.js";
import { ReadThePageAuthority, Threads } from "../ports/threads.js";
import { PendingPageRequests } from "./pending-page-requests.js";
import { PAGE_REQUEST_TIMEOUT_MS, SharedTabCalls } from "./shared-tab-calls.js";
import { SharedTabs } from "./shared-tabs.js";

const SAMPLE_TIMEOUT_MARGIN_MS = 5_000;
const DEFAULT_SAMPLE_SECONDS = 5;

/**
 * What the tools call to read the shared tab (spec 2.16). On every call, on the server, it checks
 * what the call's own words can't: that the person's Authority allows Read the page now, that the
 * calling session's Thread is the Thread the tab is shared with, and that the share's user is the
 * user the Thread belongs to. Then it asks the page, and caps and wraps the answer.
 */
@Injectable()
export class PageReads extends SharedTabCalls {
  constructor(
    tabs: SharedTabs,
    pending: PendingPageRequests,
    threads: Threads,
    private readonly authority: ReadThePageAuthority,
    answers: PageAnswers,
  ) {
    super(tabs, pending, threads, answers);
  }

  /** The tabs shared with the session's Thread, for `list_shared_tabs`. */
  async tabsOf(sessionId: string): Promise<readonly SharedTab[]> {
    const { threadId, userId } = await this.allowedToRead(sessionId);
    return this.tabs.sharesOf(threadId).filter((tab) => tab.userId === userId);
  }

  /** Asks the shared tab, `tabId` naming it when several are shared; answers the capped, wrapped text. */
  async read(sessionId: string, request: PageRequest, tabId?: string): Promise<string> {
    const { threadId, userId } = await this.allowedToRead(sessionId);
    const tab = this.tabFor(threadId, userId, tabId);
    return this.ask(sessionId, tab, request, timeoutOf(request));
  }

  private allowedToRead(sessionId: string): Promise<{ threadId: string; userId: string }> {
    return this.allowed(
      sessionId,
      (roleKey) => this.authority.allows(roleKey),
      PageBridgeRefused.notAllowed,
    );
  }
}

function timeoutOf(request: PageRequest): number {
  if (request.kind !== "page-performance") return PAGE_REQUEST_TIMEOUT_MS;
  const { seconds: asked } = request.params;
  const seconds = typeof asked === "number" ? asked : DEFAULT_SAMPLE_SECONDS;
  return seconds * 1000 + SAMPLE_TIMEOUT_MARGIN_MS;
}
