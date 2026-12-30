import { drawable } from "./figures-scale.ts";

/** Where a slice goes round the ring, in turns from the top, clockwise. */
export interface ShareSlice {
  /** Its row, by its place in the shares. */
  readonly index: number;
  readonly from: number;
  readonly to: number;
}

export interface Ring {
  readonly middle: number;
  readonly outer: number;
  readonly inner: number;
}

/** The part of the whole each share is, and none for one of nothing. */
export function slicesOf(values: readonly number[]): ShareSlice[] {
  const drawn = values.map(drawable);
  const whole = drawn.reduce((sum, value) => sum + value, 0);
  let turned = 0;
  return drawn.flatMap((value, index) => {
    if (value === 0) return [];
    const from = turned / whole;
    turned += value;
    return [{ index, from, to: turned / whole }];
  });
}

/** Round a ring of `looks` looks, each slice's own, no two beside each other the same. */
export function lookOfSlice(place: number, slices: number, looks: number): number {
  const closesTheRing = place === slices - 1 && place > 0 && place % looks === 0;
  return closesTheRing ? 2 : place % looks;
}

export function pointOnRing(middle: number, radius: number, turn: number): string {
  const angle = turn * 2 * Math.PI;
  const x = middle + radius * Math.sin(angle);
  const y = middle - radius * Math.cos(angle);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}

export function slicePath(ring: Ring, { from, to }: Pick<ShareSlice, "from" | "to">): string {
  // An arc that ends where it starts draws nothing, so a whole ring is two halves each way.
  if (to - from > 0.9999) return `${circle(ring, ring.outer, 1)}${circle(ring, ring.inner, 0)}`;
  const long = to - from > 0.5 ? 1 : 0;
  const at = (radius: number, turn: number): string => pointOnRing(ring.middle, radius, turn);
  return [
    `M${at(ring.outer, from)}`,
    `A${ring.outer} ${ring.outer} 0 ${long} 1 ${at(ring.outer, to)}`,
    `L${at(ring.inner, to)}`,
    `A${ring.inner} ${ring.inner} 0 ${long} 0 ${at(ring.inner, from)}Z`,
  ].join("");
}

function circle({ middle }: Ring, radius: number, sweep: 0 | 1): string {
  const arc = `A${radius} ${radius} 0 1 ${sweep}`;
  const top = `${middle} ${middle - radius}`;
  return `M${top}${arc} ${middle} ${middle + radius}${arc} ${top}Z`;
}

export type NumberPlace = "inside" | "outside" | "none";

/** Each slice's number: inside it, else outside the ring, else left out where they would collide. */
export function placeNumbers(
  slices: readonly ShareSlice[],
  { insideNeeds, outsideNeeds }: { readonly insideNeeds: number; readonly outsideNeeds: number },
): NumberPlace[] {
  let last = -1;
  let first: number | undefined;
  return slices.map(({ from, to }) => {
    if (to - from >= insideNeeds) return "inside";
    const middle = (from + to) / 2;
    const clearOfFirst = first === undefined || first + 1 - middle >= outsideNeeds;
    if (middle - last < outsideNeeds || !clearOfFirst) return "none";
    last = middle;
    first ??= middle;
    return "outside";
  });
}
