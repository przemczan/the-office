import type { ToolVersionWaiting } from "../domain/now.js";

/** The Tool versions that wait for the user's review; the composition root binds it. */
export abstract class ToolVersionsWaiting {
  /** Empty while none waits. */
  abstract waitingVersions(): Promise<readonly ToolVersionWaiting[]>;
}
