/** The values an axis covers, with a tick at each end and at even steps between. */
export interface FiguresScale {
  readonly from: number;
  readonly to: number;
  readonly ticks: readonly number[];
}

/** From where to where a value's part of a stack goes. */
export interface StackPart {
  readonly from: number;
  readonly to: number;
}

const MOST_STEPS = 5;
const STEP_SIZES = [1, 2, 2.5, 5, 10];

/** Beyond these, adding values up or dividing them leaves what a number can hold. */
const LARGEST_DRAWN = 1e300;
const SMALLEST_DRAWN = 1e-300;

/** The value as far as it can be drawn to scale. */
export function drawable(value: number): number {
  if (Math.abs(value) < SMALLEST_DRAWN) return 0;
  return Math.max(-LARGEST_DRAWN, Math.min(LARGEST_DRAWN, value));
}

/**
 * An axis over the values. It holds zero, so sizes compare; `mayLeaveZeroOut` lets it start nearer
 * to values that lie close together far from zero, whose changes would look flat.
 */
export function figuresScale(
  values: readonly number[],
  { mayLeaveZeroOut = false }: { readonly mayLeaveZeroOut?: boolean } = {},
): FiguresScale {
  const least = Math.min(...values);
  const most = Math.max(...values);
  const holdsZero = !(mayLeaveZeroOut && liesFarFromZero(least, most));
  const low = holdsZero ? Math.min(0, least) : least;
  const high = holdsZero ? Math.max(0, most) : most;
  if (low === high) return { from: 0, to: 1, ticks: [0, 1] };

  const step = stepFor(high - low, values.every(Number.isInteger));
  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => tickAt(first + index, step));
  return { from: ticks[0]!, to: ticks.at(-1)!, ticks };
}

/** Where each of one label's values goes in its stack: up from zero, and down from it below zero. */
export function stackOf(values: readonly number[]): StackPart[] {
  let up = 0;
  let down = 0;
  return values.map((value) => {
    const from = value < 0 ? down : up;
    const to = from + value;
    if (value < 0) down = to;
    else up = to;
    return { from, to };
  });
}

function liesFarFromZero(least: number, most: number): boolean {
  if (least <= 0 && most >= 0) return false;
  const furthest = Math.max(Math.abs(least), Math.abs(most));
  const spread = most - least;
  // Values nearly the same number would need ticks that differ only past what a number holds.
  return spread < furthest / 4 && spread > furthest * 1e-9;
}

/** Whole values get whole steps, as half a Task is no step of a count. */
function stepFor(span: number, whole: boolean): number {
  const rough = span / MOST_STEPS;
  const power = 10 ** Math.floor(Math.log10(rough));
  const steps = STEP_SIZES.map((size) => size * power);
  const wideEnough = steps.filter((step) => step >= rough * (1 - 1e-9));
  return wideEnough.find((step) => !whole || Number.isInteger(step)) ?? 10 * power;
}

/** Without the tail a decimal step leaves, such as 0.30000000000000004. */
function tickAt(place: number, step: number): number {
  return Number((place * step).toPrecision(14));
}
