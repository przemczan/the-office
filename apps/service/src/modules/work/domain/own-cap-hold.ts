import type { WeighedCap } from "./cap-waits.js";
import type { UsageMeasure } from "./usage-estimate.js";

/** What holds work with a usage cap of its own, other than a Task (spec §2.21, "The usage cap"). */
export type OwnCapHold =
  | {
      readonly kind: "cap";
      /** Such as "Usage cap (50% of the 5-hour window)". */
      readonly words: string;
      /** When the last of the caps holding it resets. */
      readonly until: Date;
      /** When the first of them does, until when a user may let it go on past them. */
      readonly nextReset: Date;
    }
  | { readonly kind: "used-up"; readonly words: string; readonly until: Date }
  /** Nothing would cap it on its engine. */
  | { readonly kind: "uncapped"; readonly words: string };

/** One cap with its words, such as "Usage cap (50% of the 5-hour window)". */
export interface WordedCap extends WeighedCap {
  readonly words: string;
}

export const MEASURED: Readonly<Record<UsageMeasure, string>> = {
  fiveHourWindow: "5-hour window",
  sevenDayWindow: "7-day window",
  tokens: "Daily cap",
  cost: "Daily cap",
};

/**
 * The caps that hold it, worded by the one that resets last. Work under way is held once the use
 * alone is past a cap; to start or go on, a use at the cap holds it too, with what the Tasks started
 * are expected to use.
 */
export function capHold(
  caps: readonly WordedCap[],
  { underWay }: { readonly underWay: boolean },
): Extract<OwnCapHold, { readonly kind: "cap" }> | undefined {
  const holding = caps
    .filter(({ cap, used, expected }) => (underWay ? used > cap : used + expected >= cap))
    .toSorted((one, other) => one.resetsAt.getTime() - other.resetsAt.getTime());
  const [first] = holding;
  const last = holding.at(-1);
  if (!first || !last) return undefined;
  return { kind: "cap", words: last.words, until: last.resetsAt, nextReset: first.resetsAt };
}
