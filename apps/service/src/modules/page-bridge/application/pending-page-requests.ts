import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { PageBridgeRefused } from "../domain/page-bridge-refused.js";

interface Pending {
  readonly requestId: string;
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: PageBridgeRefused) => void;
}

/**
 * The requests waiting for their tab's answer, one in flight per shared tab (spec 2.16): a second
 * asks "busy". Each ends exactly one way: answered, timed out, interrupted, or its tab closing.
 */
@Injectable()
export class PendingPageRequests {
  private readonly pending = new Map<string, Pending>();

  /**
   * Sends a request through `send` and waits for its answer. `interrupt` rejects it when the
   * calling session's turn is interrupted.
   */
  ask(
    sharedTabId: string,
    send: (requestId: string) => void,
    timeoutMs: number,
    interrupt?: AbortSignal,
  ): Promise<unknown> {
    if (this.pending.has(sharedTabId)) return Promise.reject(PageBridgeRefused.busy());
    if (interrupt?.aborted) return Promise.reject(PageBridgeRefused.interrupted());
    return new Promise<unknown>((resolve, reject) => {
      const requestId = randomUUID();
      const end = (settle: () => void): void => {
        if (this.pending.get(sharedTabId)?.requestId !== requestId) return;
        clearTimeout(timer);
        interrupt?.removeEventListener("abort", onInterrupt);
        this.pending.delete(sharedTabId);
        settle();
      };
      const onInterrupt = (): void => end(() => reject(PageBridgeRefused.interrupted()));
      const timer = setTimeout(
        () => end(() => reject(PageBridgeRefused.timedOut(Math.round(timeoutMs / 1000)))),
        timeoutMs,
      );
      interrupt?.addEventListener("abort", onInterrupt, { once: true });
      this.pending.set(sharedTabId, {
        requestId,
        resolve: (result) => end(() => resolve(result)),
        reject: (error) => end(() => reject(error)),
      });
      try {
        send(requestId);
      } catch (error) {
        end(() =>
          reject(error instanceof PageBridgeRefused ? error : PageBridgeRefused.tabClosed()),
        );
      }
    });
  }

  /** The page's answer: its result, or the problem it couldn't answer with. Unknown ids are ignored. */
  answer(
    sharedTabId: string,
    requestId: string,
    answer: { readonly result?: unknown; readonly problem?: string },
  ): void {
    const entry = this.pending.get(sharedTabId);
    if (entry?.requestId !== requestId) return;
    if (answer.problem !== undefined) entry.reject(PageBridgeRefused.pageProblem(answer.problem));
    else entry.resolve(answer.result);
  }

  /** The tab's socket closed or its share ended: its request fails now instead of hanging. */
  rejectAll(sharedTabId: string): void {
    this.pending.get(sharedTabId)?.reject(PageBridgeRefused.tabClosed());
  }
}
