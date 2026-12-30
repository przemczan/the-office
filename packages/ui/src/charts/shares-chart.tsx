import { useState, type ReactNode } from "react";
import { Tooltip } from "../overlays.tsx";
import { ChartBlock } from "./chart-block.tsx";
import { chartLookClass, ChartSwatch } from "./chart-look.tsx";
import { ChartTable } from "./chart-table.tsx";
import { SERIES_LOOKS, seriesLook } from "./figures-marks.tsx";
import { drawable } from "./figures-scale.ts";
import { figureWords, percentWords } from "./figures-words.ts";
import {
  lookOfSlice,
  placeNumbers,
  pointOnRing,
  slicePath,
  slicesOf,
  type Ring,
  type ShareSlice,
} from "./shares-layout.ts";

export interface SharesChartProps {
  readonly title: string;
  readonly shares: readonly { readonly label: string; readonly value: number }[];
  /** Before the switch to the table, such as a button that copies it. */
  readonly controls?: ReactNode;
}

const RING: Ring = { middle: 100, outer: 80, inner: 46 };
const NUMBERS_OUTSIDE_RADIUS = 90;
const NUMBER_ROOM_PX = { inside: 20, outside: 15 };

/** A share as its row, its slice and its number show it. */
interface ShareRow {
  readonly label: string;
  readonly value: string;
  readonly percent: string;
  /** None for a share of nothing, which has no slice. */
  readonly slice: (ShareSlice & { readonly look: number }) | undefined;
}

/**
 * Shares of a whole, whole: its title, a ring of slices and a row for each with its figures. A slice
 * and its row are tied by their number; the looks repeat, so they only help to find it.
 */
export function SharesChart({ title, shares, controls }: SharesChartProps): ReactNode {
  const [asTable, setAsTable] = useState(false);
  const rows = rowsOf(shares);
  return (
    <div className="shares-chart">
      <ChartBlock
        heading={title}
        controls={controls}
        asTable={asTable}
        onAsTable={setAsTable}
        chart={
          <div className="shares-chart-body">
            <SharesRing title={title} rows={rows} />
            <SharesLegend rows={rows} />
          </div>
        }
        table={
          <ChartTable
            label={title}
            columns={["Label", "Value", "Share"]}
            rows={rows.map(({ label, value, percent }) => ({
              name: label,
              figures: [value, percent],
            }))}
          />
        }
      />
    </div>
  );
}

function SharesRing({
  title,
  rows,
}: {
  readonly title: string;
  readonly rows: readonly ShareRow[];
}): ReactNode {
  const slices = rows.flatMap(({ slice }) => slice ?? []);
  const numbers = placeNumbers(slices, {
    insideNeeds: turnsOf(NUMBER_ROOM_PX.inside, insideRadius),
    outsideNeeds: turnsOf(NUMBER_ROOM_PX.outside, NUMBERS_OUTSIDE_RADIUS),
  });
  return (
    <div className="shares-ring" role="img" aria-label={summaryOf(title, rows)}>
      {slices.map((slice) => {
        const { label, value, percent } = rows[slice.index]!;
        return (
          <div
            key={slice.index}
            className="shares-slice"
            style={{ clipPath: `path("${slicePath(RING, slice)}")` }}
          >
            <Tooltip content={`${slice.index + 1}. ${label}: ${value} (${percent})`}>
              <i className={chartLookClass(seriesLook(slice.look))} />
            </Tooltip>
          </div>
        );
      })}
      <svg viewBox="0 0 200 200" width="200" height="200">
        {slices.length === 0 && (
          <path className="shares-ring-empty" d={slicePath(RING, { from: 0, to: 1 })} />
        )}
        {slices.map((slice, place) => (
          <g key={slice.index}>
            <path className="shares-ring-edge" d={slicePath(RING, slice)} />
            {numbers[place] === "inside" && <SliceNumber slice={slice} radius={insideRadius} />}
            {numbers[place] === "outside" && (
              <SliceNumber slice={slice} radius={NUMBERS_OUTSIDE_RADIUS} />
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

const insideRadius = (RING.outer + RING.inner) / 2;

function SliceNumber({
  slice,
  radius,
}: {
  readonly slice: ShareSlice;
  readonly radius: number;
}): ReactNode {
  const place = pointOnRing(RING.middle, radius, (slice.from + slice.to) / 2);
  return (
    <g transform={`translate(${place})`}>
      {radius === insideRadius && <circle r="9" />}
      <text y="4" textAnchor="middle">
        {slice.index + 1}
      </text>
    </g>
  );
}

function SharesLegend({ rows }: { readonly rows: readonly ShareRow[] }): ReactNode {
  return (
    <ol className="shares-legend">
      {rows.map(({ label, value, percent, slice }, index) => (
        <li key={index}>
          <span className="shares-legend-number">{index + 1}</span>
          {slice === undefined ? (
            <span className="shares-legend-none" />
          ) : (
            <ChartSwatch look={seriesLook(slice.look)} />
          )}
          <span className="shares-legend-label">{label}</span>
          <span className="shares-legend-figures">
            {value} <span>{percent}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function rowsOf(shares: SharesChartProps["shares"]): ShareRow[] {
  const values = shares.map(({ value }) => drawable(value));
  const whole = values.reduce((sum, value) => sum + value, 0);
  const slices = slicesOf(values);
  return shares.map(({ label, value }, index) => {
    const place = slices.findIndex((slice) => slice.index === index);
    const slice = slices[place];
    return {
      label,
      value: figureWords(value),
      percent: percentWords(values[index]!, whole),
      slice: slice && { ...slice, look: lookOfSlice(place, slices.length, SERIES_LOOKS.length) },
    };
  });
}

/** How far round the ring so many pixels go at this distance from its middle. */
function turnsOf(pixels: number, radius: number): number {
  return pixels / (2 * Math.PI * radius);
}

function summaryOf(title: string, rows: readonly ShareRow[]): string {
  return `Donut chart, ${title}. ${rows.map(({ label, percent }) => `${label}: ${percent}`).join("; ")}.`;
}
