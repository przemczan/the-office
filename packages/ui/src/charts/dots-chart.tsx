import { useRef, type ReactNode } from "react";
import { chartStepsProps } from "./chart-steps.ts";
import { layLogAxis, logTicks, type LogAxis } from "./log-axis.ts";
import { useWidthOf } from "./use-width-of.ts";

/** A dot's shape, so two kinds are told apart without their colour. */
export type ChartDotShape = "disc" | "diamond";

export interface DotsChartDot {
  readonly id: string;
  readonly shape: ChartDotShape;
  readonly across: number;
  readonly up: number;
  /** Its tooltip and its accessible name. */
  readonly name: string;
}

export interface DotsChartProps {
  readonly label: string;
  /** In the order the arrow keys go through them. */
  readonly dots: readonly DotsChartDot[];
  /** The dot picked, by its place in `dots`. */
  readonly picked: number;
  readonly onPick: (index: number) => void;
  /** What both axes cover at least; they go on as far as the dots need. */
  readonly covers: { readonly from: number; readonly to: number };
  readonly acrossLabel: string;
  readonly upLabel: string;
  readonly valueWords: (value: number) => string;
  /** What a dot above the line of equal values means, and one below it. */
  readonly aboveWords: string;
  readonly belowWords: string;
  /** The band around that line: up to this many times over it, and as many under it. */
  readonly bandFactor: number;
  /** Under the chart: what the line and the band are. */
  readonly note?: string;
}

const EDGE = { left: 46, right: 12, top: 26, bottom: 42 };
const HEIGHT_PX = { least: 350, most: 500, ofWidth: 0.58 };
/** What a tick's words need across. */
const TICK_ROOM_PX = 56;
const DOT_RADIUS = 6;
const HIT_RADIUS = 13;
const RING_RADIUS = 11;

/**
 * Dots on two axes with one scale, each step multiplying, to compare two figures of many things: a
 * dashed line where they are equal and a shaded band around it.
 */
export function DotsChart({
  label,
  dots,
  picked,
  onPick,
  covers,
  acrossLabel,
  upLabel,
  valueWords,
  aboveWords,
  belowWords,
  bandFactor,
  note,
}: DotsChartProps): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  const width = useWidthOf(root);
  const height = Math.round(
    Math.min(HEIGHT_PX.most, Math.max(HEIGHT_PX.least, width * HEIGHT_PX.ofWidth)),
  );
  const right = width - EDGE.right;
  const bottom = height - EDGE.bottom;
  const axis = layLogAxis(
    dots.flatMap(({ across, up }) => [across, up]),
    covers,
  );
  const xAt = (place: number): number => EDGE.left + place * (right - EDGE.left);
  const yAt = (place: number): number => bottom - place * (bottom - EDGE.top);
  const ticks = logTicks(axis, Math.floor((right - EDGE.left) / TICK_ROOM_PX));
  const placed = dots.map((dot) => ({
    dot,
    x: xAt(axis.placeOf(dot.across)),
    y: yAt(axis.placeOf(dot.up)),
  }));
  const pickedDot = placed[picked];
  return (
    <div
      ref={root}
      className="dots-chart"
      aria-label={label}
      {...chartStepsProps({ count: dots.length, picked, onPick })}
    >
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height}>
        <g aria-hidden="true">
          <path className="dots-chart-band" d={bandPath(axis, bandFactor, xAt, yAt)} />
          {ticks.map((tick) => {
            const x = xAt(axis.placeOf(tick));
            const y = yAt(axis.placeOf(tick));
            return (
              <g key={tick}>
                <path
                  className="dots-chart-grid"
                  d={`M${x} ${EDGE.top}V${bottom}M${EDGE.left} ${y}H${right}`}
                />
                <text x={x} y={height - 24} textAnchor={tick === axis.to ? "end" : "middle"}>
                  {valueWords(tick)}
                </text>
                <text x={EDGE.left - 8} y={y + 4} textAnchor="end">
                  {valueWords(tick)}
                </text>
              </g>
            );
          })}
          <path className="dots-chart-equal" d={`M${xAt(0)} ${yAt(0)}L${xAt(1)} ${yAt(1)}`} />
          <text className="dots-chart-side" x={EDGE.left + 12} y={EDGE.top + 20}>
            {aboveWords}
          </text>
          <text className="dots-chart-side" x={right - 10} y={bottom - 14} textAnchor="end">
            {belowWords}
          </text>
          <text x={(EDGE.left + right) / 2} y={height - 6} textAnchor="middle">
            {acrossLabel}
          </text>
          <text x={4} y={12}>
            {upLabel}
          </text>
        </g>
        {/* Under every dot, so what is around one never covers another. */}
        <g aria-hidden="true">
          {placed.map(({ dot, x, y }, index) => (
            <circle
              key={dot.id}
              className="dots-chart-around"
              cx={x}
              cy={y}
              r={HIT_RADIUS}
              onClick={() => onPick(index)}
            />
          ))}
        </g>
        {placed.map(({ dot, x, y }, index) => (
          <g
            key={dot.id}
            role="button"
            // The chart is one tab stop, and its arrow keys go through the dots.
            tabIndex={-1}
            className="dots-chart-dot"
            aria-label={dot.name}
            aria-pressed={index === picked}
            onClick={() => onPick(index)}
          >
            <title>{dot.name}</title>
            <DotMark shape={dot.shape} x={x} y={y} />
          </g>
        ))}
        {pickedDot && (
          // Drawn again over the rest, as others may lie on it.
          <g className="dots-chart-picked" aria-hidden="true">
            <DotMark shape={pickedDot.dot.shape} x={pickedDot.x} y={pickedDot.y} />
            <circle className="dots-chart-ring" cx={pickedDot.x} cy={pickedDot.y} r={RING_RADIUS} />
          </g>
        )}
      </svg>
      {note !== undefined && <p className="chart-quiet">{note}</p>}
    </div>
  );
}

/** A dot beside the words that name its kind. */
export function ChartDotSwatch({ shape }: { readonly shape: ChartDotShape }): ReactNode {
  return (
    <svg className="chart-dot-swatch" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <DotMark shape={shape} x={9} y={9} />
    </svg>
  );
}

function DotMark({
  shape,
  x,
  y,
}: {
  readonly shape: ChartDotShape;
  readonly x: number;
  readonly y: number;
}): ReactNode {
  if (shape === "disc") return <circle className="chart-dot-disc" cx={x} cy={y} r={DOT_RADIUS} />;
  const r = DOT_RADIUS;
  return (
    <path className="chart-dot-diamond" d={`M${x} ${y - r}l${r} ${r}l${-r} ${r}l${-r} ${-r}z`} />
  );
}

/** From `factor` times under the line of equal values to `factor` times over it, within the axes. */
function bandPath(
  axis: LogAxis,
  factor: number,
  xAt: (place: number) => number,
  yAt: (place: number) => number,
): string {
  const off = axis.spanOf(factor);
  const corners = [
    [0, 0],
    [0, off],
    [1 - off, 1],
    [1, 1],
    [1, 1 - off],
    [off, 0],
  ] as const;
  return `M${corners.map(([across, up]) => `${xAt(across)} ${yAt(up)}`).join("L")}Z`;
}
