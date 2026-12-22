/**
 * What holds a Start without refusing it (spec §2.1, "A queue for Start"): its reason in full, as
 * the Task page, Now and Start show it, and its short reason, as the board card shows it.
 */
export interface Wait {
  readonly reason: string;
  readonly short: string;
  /**
   * Set on usage's waits: a Window cap, a Daily cap, a used-up window, no Stand-in Engine with
   * room, or an engine an override forces waiting for its reset.
   */
  readonly usage?: true;
  /**
   * Set on the waits that other work must end: a blocker, what the Initiative waits for, the
   * Initiative's Pause and an Overlap; a free desk or person, usage, the fire alarm and a scheduled
   * update or restart aren't.
   */
  readonly otherWork?: true;
}

/** The full reasons of the waits, in their order. */
export function reasonsOf(waits: readonly Wait[]): string[] {
  return waits.map(({ reason }) => reason);
}

/** The short reasons of the waits, in their order. */
export function shortReasonsOf(waits: readonly Wait[]): string[] {
  return waits.map(({ short }) => short);
}

/** Whether other work holds the Task (`Wait.otherWork`), whatever else does. */
export function heldByOtherWork(waits: readonly Wait[]): boolean {
  return waits.some(({ otherWork }) => otherWork === true);
}

/** The short reasons of usage's waits alone, in their order. */
export function usageShortReasonsOf(waits: readonly Wait[]): string[] {
  return waits.flatMap(({ short, usage }) => (usage ? [short] : []));
}
