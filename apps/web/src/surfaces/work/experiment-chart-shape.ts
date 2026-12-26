import type { ExperimentProgress } from "@the-office/contracts";

/** The chart's box is 100 by 100, stretched over whatever room it has; y grows downwards. */
const TOP = 7;
const DRAWN = 86;
/** Where a try with no score stands. */
const FOOT = 97;

export interface ScoresChart {
  /** Where a try stands along the bottom, in %. */
  readonly x: (number: number) => number;
  /** Where a score stands, in %; one with none at the foot. */
  readonly y: (standing: number | null) => number;
  /** The last finished try. */
  readonly last: number;
  /** How many tries the bottom has room for. */
  readonly slots: number;
  /** The best score so far, in steps, as an SVG polyline's points. */
  readonly bestLine: string;
  /** The ground between the best score and the start's, as a polygon's points. */
  readonly gain: string;
}

/** Where each score of the tries stands, with room for `slots` of them or for all there are. */
export function scoresChart(
  start: number,
  finished: ExperimentProgress["finished"],
  slots = 1,
): ScoresChart {
  const scores = [start, ...finished.flatMap(({ standing }) => standing ?? [])];
  const low = Math.min(...scores);
  const range = Math.max(...scores) - low || 1;
  const last = finished.at(-1)?.number ?? 0;
  const room = Math.max(slots, last, 1);
  const x = (number: number): number => (number / room) * 100;
  const y = (standing: number | null): number =>
    standing === null ? FOOT : TOP + DRAWN - ((standing - low) / range) * DRAWN;
  const steps: [number, number][] = [[0, y(start)]];
  let level = y(start);
  for (const { number, result, standing } of finished) {
    if (result !== "kept" || standing === null) continue;
    steps.push([x(number), level], [x(number), y(standing)]);
    level = y(standing);
  }
  steps.push([x(last), level]);
  return {
    x,
    y,
    last,
    slots: room,
    bestLine: points(steps),
    gain: points([...steps, [x(last), y(start)]]),
  };
}

function points(pairs: readonly (readonly [number, number])[]): string {
  return pairs.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

/** The tries named along the bottom, few enough to stand apart. */
export function chartTicks(slots: number): number[] {
  const step = [1, 2, 4, 5, 10, 20, 25, 50, 100].find((each) => slots / each <= 8) ?? 100;
  return Array.from({ length: Math.floor(slots / step) }, (_, index) => (index + 1) * step);
}
