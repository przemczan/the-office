import type { ToolRequestWaiting } from "../domain/now.js";

/**
 * What Shelf tools ask first from the background, which waits for the user's answer; the
 * composition root binds it.
 */
export abstract class ToolRequestsWaiting {
  /** Only those that can still be answered; empty while none waits. */
  abstract waitingRequests(): Promise<readonly ToolRequestWaiting[]>;
}
