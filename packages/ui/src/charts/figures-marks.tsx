import type { ReactNode } from "react";
import type { ChartLook } from "./chart-look.tsx";

/** The looks of a chart's series in their order; the warning's colour and an outline aren't among them. */
export const SERIES_LOOKS = [
  "solid",
  "upright",
  "dotted",
  "level",
  "striped",
  "hatched",
] as const satisfies readonly ChartLook[];

export function seriesLook(index: number): ChartLook {
  return SERIES_LOOKS[index % SERIES_LOOKS.length]!;
}

/** Each marker around its own middle, 8 to 10 pixels across. */
const MARKERS = [
  "M-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z",
  "M-3.5 -3.5H3.5V3.5H-3.5Z",
  "M0 -4.8L4.6 3.6H-4.6Z",
  "M0 -5L5 0L0 5L-5 0Z",
  "M0 4.8L4.6 -3.6H-4.6Z",
  "M-1.4 -4.5H1.4V-1.4H4.5V1.4H1.4V4.5H-1.4V1.4H-4.5V-1.4H-1.4Z",
];

function lineClass(index: number): string {
  return `figures-line figures-line-${index % MARKERS.length}`;
}

export interface FiguresPoint {
  readonly x: number;
  readonly y: number;
}

/** A series' line, by dashes and a marker's shape as well as colour. */
export function FiguresLine({
  index,
  points,
  markerEvery,
}: {
  readonly index: number;
  readonly points: readonly FiguresPoint[];
  readonly markerEvery: number;
}): ReactNode {
  return (
    <g className={lineClass(index)}>
      <path
        className="figures-line-path"
        d={`M${points.map(({ x, y }) => `${x} ${y}`).join("L")}`}
      />
      {points.map(
        ({ x, y }, place) =>
          place % markerEvery === 0 && (
            <path
              key={place}
              className="figures-line-marker"
              d={MARKERS[index % MARKERS.length]}
              transform={`translate(${x} ${y})`}
            />
          ),
      )}
    </g>
  );
}

/** A line beside the words that name it. */
export function LineSwatch({ index }: { readonly index: number }): ReactNode {
  return (
    <svg
      className="figures-line-swatch"
      width="34"
      height="12"
      viewBox="0 0 34 12"
      aria-hidden="true"
    >
      <g className={lineClass(index)}>
        <path className="figures-line-path" d="M0 6H34" />
        <path
          className="figures-line-marker"
          d={MARKERS[index % MARKERS.length]}
          transform="translate(17 6)"
        />
      </g>
    </svg>
  );
}
