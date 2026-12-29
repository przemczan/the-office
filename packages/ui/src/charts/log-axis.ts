/** An axis that multiplies at each step, so small and large values share it. */
export interface LogAxis {
  readonly from: number;
  readonly to: number;
  /** Where a value stands, from 0 at the start to 1 at the end; 0 itself stands at the start. */
  readonly placeOf: (value: number) => number;
  /** How far apart two values stand when one is `factor` times the other. */
  readonly spanOf: (factor: number) => number;
}

const ROUND_STEPS = [1, 2, 5] as const;

/** An axis over `from` to `to`, longer at either end as far as the values need. */
export function layLogAxis(
  values: readonly number[],
  { from, to }: { readonly from: number; readonly to: number },
): LogAxis {
  const drawn = values.filter((value) => value > 0);
  const start = roundUnder(drawn.reduce((least, value) => Math.min(least, value), from));
  const end = roundOver(drawn.reduce((most, value) => Math.max(most, value), to));
  const spanOf = (factor: number): number => Math.log(factor) / Math.log(end / start);
  return {
    from: start,
    to: end,
    placeOf: (value) => (value <= start ? 0 : spanOf(value / start)),
    spanOf,
  };
}

/** The axis's round values (1, 2 and 5 times a power of ten), at most `most` of them, evenly picked. */
export function logTicks({ from, to }: LogAxis, most: number): readonly number[] {
  const ticks: number[] = [];
  for (let power = Math.floor(Math.log10(from)); 10 ** power <= to; power += 1) {
    ticks.push(
      ...ROUND_STEPS.map((step) => step * 10 ** power).filter((at) => at >= from && at <= to),
    );
  }
  const every = Math.ceil(ticks.length / Math.max(1, most));
  return ticks.filter((_, index) => index % every === 0);
}

/** The largest round value not over this one. */
function roundUnder(value: number): number {
  const power = powerOfTenUnder(value);
  return (ROUND_STEPS.findLast((step) => step * power <= value) ?? 1) * power;
}

/** The smallest round value not under this one. */
function roundOver(value: number): number {
  const power = powerOfTenUnder(value);
  return (ROUND_STEPS.find((step) => step * power >= value) ?? 10) * power;
}

function powerOfTenUnder(value: number): number {
  return 10 ** Math.floor(Math.log10(value));
}
