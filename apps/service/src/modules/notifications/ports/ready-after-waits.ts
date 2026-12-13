import type { ReadyRecord } from "../domain/now.js";

/**
 * The Ideas and Initiatives whose every wait is met, from Work's waits (spec §2.7, "Ready to shape
 * and ready to start on Now"); the composition root binds it.
 */
export abstract class ReadyAfterWaits {
  /** The new Ideas that waited, each wait now met. */
  abstract readyToShape(): Promise<readonly ReadyRecord[]>;
  /** The active Initiatives that waited, each wait now met, none of whose Tasks has started. */
  abstract readyToStart(): Promise<readonly ReadyRecord[]>;
}
