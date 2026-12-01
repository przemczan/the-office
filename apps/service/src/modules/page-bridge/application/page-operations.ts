import { Injectable } from "@nestjs/common";
import { PageBridgeRefused } from "../domain/page-bridge-refused.js";
import type { PageRequest } from "../ports/page-bridge-link.js";
import { PageAnswers } from "../ports/page-answers.js";
import { OperateThePageAuthority, Threads } from "../ports/threads.js";
import { PendingPageRequests } from "./pending-page-requests.js";
import { PAGE_REQUEST_TIMEOUT_MS, SharedTabCalls } from "./shared-tab-calls.js";
import { SharedTabs } from "./shared-tabs.js";

const SCRIPT_TIMEOUT_MARGIN_MS = 5_000;
const DEFAULT_SCRIPT_SECONDS = 10;

/**
 * What the tools call to operate the shared tab (spec 2.16): beside `PageReads`, with the same
 * checks, and two more on every call: that the person's Authority allows Operate the page now, and
 * that the share's access is read and write. Then it asks the page, and caps and wraps the answer.
 */
@Injectable()
export class PageOperations extends SharedTabCalls {
  constructor(
    tabs: SharedTabs,
    pending: PendingPageRequests,
    threads: Threads,
    private readonly authority: OperateThePageAuthority,
    answers: PageAnswers,
  ) {
    super(tabs, pending, threads, answers);
  }

  /** Asks the shared tab to do `request`, `tabId` naming it when several are shared. */
  async operate(sessionId: string, request: PageRequest, tabId?: string): Promise<string> {
    const { threadId, userId } = await this.allowed(
      sessionId,
      (roleKey) => this.authority.allows(roleKey),
      PageBridgeRefused.notAllowedToOperate,
    );
    const tab = this.tabFor(threadId, userId, tabId);
    if (tab.access !== "read-and-write") throw PageBridgeRefused.readingOnly();
    return this.ask(sessionId, tab, request, timeoutOf(request));
  }
}

function timeoutOf(request: PageRequest): number {
  if (request.kind !== "run-script") return PAGE_REQUEST_TIMEOUT_MS;
  const { timeoutSeconds: asked } = request.params;
  const seconds = typeof asked === "number" ? asked : DEFAULT_SCRIPT_SECONDS;
  return seconds * 1000 + SCRIPT_TIMEOUT_MARGIN_MS;
}
