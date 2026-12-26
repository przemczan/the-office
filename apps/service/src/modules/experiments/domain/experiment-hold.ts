/**
 * What The Office looks at again whenever it changes, rather than when the hold is over: the room
 * normal Tasks leave, and the Experiment's usage cap.
 */
export type HeldFor = "gave-way" | "usage-cap";

/** What holds an Experiment by itself, and until when, as far as that is known. */
export interface Hold {
  /** Null while only its turn or the fire alarm holds it. */
  readonly reason: string | null;
  readonly until: Date | null;
  /** Null for any other reason, such as nobody in its Role, which stands until it is over. */
  readonly heldFor: HeldFor | null;
}

export const NO_HOLD: Hold = { reason: null, until: null, heldFor: null };

/** Whether it still holds the Experiment at `now`. */
export function holdsNow({ reason, until }: Hold, now: Date): boolean {
  return reason !== null && (until === null || until > now);
}

/** Whether it holds until its time, whatever changes before that. */
export function standsUntilOver(hold: Hold, now: Date): boolean {
  return hold.heldFor === null && hold.until !== null && holdsNow(hold, now);
}

export function sameHold(one: Hold, other: Hold): boolean {
  return (
    one.reason === other.reason &&
    one.heldFor === other.heldFor &&
    one.until?.getTime() === other.until?.getTime()
  );
}

/** When the first of the holds is over; undefined when none has a time ahead. */
export function firstHoldOver(holds: readonly Hold[], now: Date): Date | undefined {
  return holds
    .flatMap(({ until }) => (until !== null && until > now ? [until] : []))
    .toSorted((one, other) => one.getTime() - other.getTime())[0];
}
