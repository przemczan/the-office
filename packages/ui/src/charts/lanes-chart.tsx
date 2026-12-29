import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { chartLookClass, type ChartLook } from "./chart-look.tsx";
import { chartStepsProps } from "./chart-steps.ts";
import {
  axisTicks,
  layTimeAxis,
  midnightsOn,
  roundTimesOn,
  type AxisPiece,
  type AxisTick,
  type TimeAxis,
  type TimeSpan,
} from "./time-axis.ts";

/** The width the lanes are laid for until they are measured, and where nothing is laid out. */
const UNMEASURED_WIDTH_PX = 720;
/** The width from which a bar prints its length. */
const PRINTS_FROM_PX = 74;

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });

export interface LanesChartBar extends TimeSpan {
  readonly id: string;
  /** The lane it stands in. */
  readonly laneId: string;
  readonly look: ChartLook;
  /** Whether it may be folded when it is long. */
  readonly foldable: boolean;
  /** How long it was, printed on it where there is room. */
  readonly length: string;
  /** Its tooltip and its accessible name. */
  readonly name: string;
  /** Thin lines under it, for what else held during it. */
  readonly under?: readonly (TimeSpan & { readonly look: ChartLook })[];
  readonly dimmed?: boolean;
}

export interface ChartLane {
  readonly id: string;
  readonly name: string;
  /** Under its name, such as how long it took in all. */
  readonly note: string;
  readonly mark?: ReactNode;
}

export interface LanesChartProps {
  readonly label: string;
  /** In order, none over another; what lies between two shows empty. */
  readonly bars: readonly LanesChartBar[];
  /** The first lane, which holds every bar. */
  readonly whole: Omit<ChartLane, "id">;
  readonly lanes: readonly ChartLane[];
  /** The bar picked, by its place in `bars`. */
  readonly picked: number;
  readonly onPick: (index: number) => void;
  /** Folds each foldable bar, and each gap, longer than this many milliseconds. */
  readonly foldsOver?: number;
  /** Under the chart while anything is folded. */
  readonly foldedNote?: string;
  /** Whether its end is the present, which a line marks. */
  readonly goesOn?: boolean;
}

/** Lanes on one time axis: what went on, one thing at a time, each in the lane it belongs to. */
export function LanesChart({
  label,
  bars,
  whole,
  lanes,
  picked,
  onPick,
  foldsOver,
  foldedNote,
  goesOn = false,
}: LanesChartProps): ReactNode {
  const axisElement = useRef<HTMLDivElement>(null);
  const widthPx = useWidthOf(axisElement);
  const axis = useMemo(() => layTimeAxis(bars, foldsOver), [bars, foldsOver]);
  const pieces = useMemo(() => pieceByBar(axis, bars), [axis, bars]);
  const pickedPiece = pieces[picked];
  const end = axis.pieces.at(-1)?.to;
  const drawn = (laneId: string | undefined): ReactNode =>
    bars.map((bar, index) => {
      const piece = pieces[index];
      if (piece === undefined || (laneId !== undefined && bar.laneId !== laneId)) return null;
      return (
        <LaneBar
          key={bar.id}
          bar={bar}
          piece={piece}
          axis={axis}
          prints={piece.folded || (piece.width / 100) * widthPx > PRINTS_FROM_PX}
          isPicked={index === picked}
          inWhole={laneId === undefined}
          onPick={() => onPick(index)}
        />
      );
    });
  return (
    <div
      className="lanes-chart"
      aria-label={label}
      {...chartStepsProps({ count: bars.length, picked, onPick })}
    >
      <div className="lanes-chart-axis" aria-hidden="true">
        <div ref={axisElement}>
          {axisTicks(axis, { widthPx, goesOn }).map((tick) => (
            <Tick key={tick.at} tick={tick} />
          ))}
          {goesOn && end !== undefined && (
            <span className="lanes-chart-now">Now {CLOCK.format(end)}</span>
          )}
        </div>
      </div>
      <div className="lanes-chart-lanes">
        <div className="lanes-chart-grid" aria-hidden="true">
          {roundTimesOn(axis, widthPx).map((at) => (
            <i key={at} style={{ left: `${axis.placeOf(at)}%` }} />
          ))}
          {midnightsOn(axis).map((at) => (
            <i
              key={`midnight ${at}`}
              className="midnight"
              style={{ left: `${axis.placeOf(at)}%` }}
            />
          ))}
          {pickedPiece && <i className="picked" style={placeStyle(pickedPiece)} />}
          {goesOn && <i className="now" />}
        </div>
        <Lane lane={whole} isWhole>
          {drawn(undefined)}
        </Lane>
        {lanes.map((lane) => (
          <Lane key={lane.id} lane={lane}>
            {drawn(lane.id)}
          </Lane>
        ))}
      </div>
      {foldedNote !== undefined && pieces.some((piece) => piece?.folded) && (
        <p className="chart-quiet">{foldedNote}</p>
      )}
    </div>
  );
}

function Lane({
  lane: { name, note, mark },
  isWhole = false,
  children,
}: {
  readonly lane: Omit<ChartLane, "id">;
  readonly isWhole?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className={`lanes-chart-lane${isWhole ? " whole" : ""}`} role="group" aria-label={name}>
      <div className="lanes-chart-name">
        <span className="lanes-chart-mark">{mark}</span>
        <span className="lanes-chart-words" title={name}>
          {name}
        </span>
        <small>{note}</small>
      </div>
      <div className="lanes-chart-track">{children}</div>
    </div>
  );
}

function LaneBar({
  bar,
  piece,
  axis,
  prints,
  isPicked,
  inWhole,
  onPick,
}: {
  readonly bar: LanesChartBar;
  readonly piece: AxisPiece;
  readonly axis: TimeAxis;
  readonly prints: boolean;
  readonly isPicked: boolean;
  /** In the lane that holds every bar, where the picked one is shaded and not ringed. */
  readonly inWhole: boolean;
  readonly onPick: () => void;
}): ReactNode {
  const classes = ["lanes-chart-bar", chartLookClass(bar.look)];
  if (piece.folded) classes.push("folded");
  if (bar.dimmed) classes.push("dimmed");
  if (isPicked && !inWhole) classes.push("picked");
  return (
    <>
      <button
        type="button"
        // The chart is one tab stop, and its arrow keys go through the bars.
        tabIndex={-1}
        className={classes.join(" ")}
        style={placeStyle(piece)}
        title={bar.name}
        aria-label={bar.name}
        aria-pressed={isPicked}
        onClick={onPick}
      >
        {prints && <span>{bar.length}</span>}
      </button>
      {!inWhole &&
        bar.under?.map(({ look, from, to }) => {
          const left = axis.placeOf(from);
          return (
            <span
              key={`${look} ${from}`}
              className={`lanes-chart-under ${chartLookClass(look)}${bar.dimmed ? " dimmed" : ""}`}
              style={placeStyle({ left, width: axis.placeOf(to) - left })}
              aria-hidden="true"
            />
          );
        })}
    </>
  );
}

function Tick({ tick: { at, left, namesDay } }: { readonly tick: AxisTick }): ReactNode {
  const classes = ["lanes-chart-tick"];
  if (namesDay) classes.push("day");
  if (left < 1) classes.push("first");
  if (left > 96) classes.push("last");
  return (
    <span className={classes.join(" ")} style={{ left: `${left}%` }}>
      {namesDay ? dayTickWords(at) : CLOCK.format(at)}
    </span>
  );
}

/** "Wed 23 Dec 08:05", and at midnight the day alone. */
function dayTickWords(at: number): string {
  const day = DAY.format(at).replace(",", "");
  const clock = CLOCK.format(at);
  return clock === "00:00" ? day : `${day} ${clock}`;
}

function placeStyle({ left, width }: Pick<AxisPiece, "left" | "width">): {
  readonly left: string;
  readonly width: string;
} {
  return { left: `${left}%`, width: `${width}%` };
}

/** Each bar's piece of the axis, which has pieces for the gaps too. */
function pieceByBar(
  { pieces }: TimeAxis,
  bars: readonly LanesChartBar[],
): readonly (AxisPiece | undefined)[] {
  const byStart = new Map(pieces.map((piece) => [`${piece.from} ${piece.to}`, piece]));
  return bars.map(({ from, to }) => byStart.get(`${from} ${to}`));
}

function useWidthOf(element: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const measured = element.current;
    if (measured === null || typeof ResizeObserver === "undefined") return;
    // It reports once on being observed, before the first paint.
    const resizing = new ResizeObserver(() => setWidth(measured.clientWidth));
    resizing.observe(measured);
    return () => resizing.disconnect();
  }, [element]);
  return width === 0 ? UNMEASURED_WIDTH_PX : width;
}
