import type { ReactNode } from "react";

/** The share of a limit from which its use turns amber; it never turns red, as nothing failed. */
const NEAR_SHARE = 0.8;

export const nearLimit = (used: number, limit: number): boolean =>
  limit > 0 && used / limit >= NEAR_SHARE;

/** A figure's fill, 0 to 100 (%). */
export const fillOf = (used: number, limit: number): number =>
  limit > 0 ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;

/**
 * Beside a limit's title: "2 of 3" with a small meter and what is counted, amber from 80% of the
 * limit (spec 4.1, "Components"). The meter only draws what the numbers say.
 */
export function UseMeter({
  used,
  limit,
  words,
}: {
  readonly used: number;
  readonly limit: number;
  /** What is counted: "desks in use", "running". */
  readonly words: string;
}): ReactNode {
  return (
    <span className="limit-use" data-near={nearLimit(used, limit) || undefined}>
      <span className="limit-use-figure">
        {used} of {limit}
      </span>
      <span className="limit-meter" aria-hidden="true">
        <i style={{ width: `${fillOf(used, limit)}%` }} />
      </span>
      {words}
    </span>
  );
}
