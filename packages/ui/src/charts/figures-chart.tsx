import { useRef, useState, type ReactNode } from "react";
import { Tooltip } from "../overlays.tsx";
import { ChartBlock } from "./chart-block.tsx";
import { chartLookClass, ChartSwatch } from "./chart-look.tsx";
import { ChartTable } from "./chart-table.tsx";
import { placeLabels, roomFor } from "./figures-layout.ts";
import { FiguresLine, LineSwatch, seriesLook } from "./figures-marks.tsx";
import { drawable, figuresScale, stackOf, type FiguresScale } from "./figures-scale.ts";
import { figureWords, shortFigureWords, tickWords } from "./figures-words.ts";
import { useWidthOf } from "./use-width-of.ts";

export interface FiguresChartSeries {
  readonly name: string;
  readonly values: readonly number[];
}

export interface FiguresChartProps {
  readonly kind: "bar" | "stacked-bar" | "line";
  readonly title: string;
  readonly labels: readonly string[];
  readonly series: readonly FiguresChartSeries[];
  /** Before the switch to the table, such as a button that copies it. */
  readonly controls?: ReactNode;
}

const KIND_WORDS = { bar: "Bar chart", "stacked-bar": "Stacked bar chart", line: "Line chart" };

const SCALE_HEIGHT_PX = 170;
/** Over the scale, and under it where something may end there: room for a figure. */
const FIGURE_EDGE_PX = 20;
const BARE_EDGE_PX = 6;
const TICK_GAP_PX = 8;
const FIGURE_HEIGHT_PX = 16;
const FIGURE_GAP_PX = 6;
/** What a bar needs across for its pattern to be told from another's. */
const PATTERN_LEAST_PX = 8;
const BAR_LEAST_PX = 4;
const BAR_MOST_PX = 48;
const BAR_GAP_PX = 2;
/** How much of its slot a label's bars take. */
const SLOT_FILLED = 0.78;
const LINE_SLOT_LEAST_PX = 7;
const MARKERS_APART_PX = 14;

/**
 * Figures of one or more series over the same labels, whole: its title, its legend, the chart and
 * the same figures as a table. Only for showing; nothing on it is picked.
 */
export function FiguresChart({
  kind,
  title,
  labels,
  series,
  controls,
}: FiguresChartProps): ReactNode {
  const [asTable, setAsTable] = useState(false);
  const only = series.length === 1 ? series[0]!.name : undefined;
  return (
    <div className="figures-chart">
      <ChartBlock
        heading={title}
        note={only === title ? undefined : only}
        controls={controls}
        asTable={asTable}
        onAsTable={setAsTable}
        chart={
          <>
            {series.length > 1 && <Legend kind={kind} series={series} />}
            <Plot kind={kind} title={title} labels={labels} series={series} />
          </>
        }
        table={
          <ChartTable
            label={title}
            columns={["Label", ...series.map(({ name }) => name)]}
            rows={labels.map((name, index) => ({
              name,
              figures: series.map(({ values }) => figureWords(values[index]!)),
            }))}
          />
        }
      />
    </div>
  );
}

function Legend({ kind, series }: Pick<FiguresChartProps, "kind" | "series">): ReactNode {
  return (
    <ul className="figures-legend">
      {series.map(({ name }, index) => (
        <li key={index}>
          <SeriesSwatch kind={kind} index={index} />
          <span>{name}</span>
        </li>
      ))}
    </ul>
  );
}

function SeriesSwatch({
  kind,
  index,
}: {
  readonly kind: FiguresChartProps["kind"];
  readonly index: number;
}): ReactNode {
  return kind === "line" ? <LineSwatch index={index} /> : <ChartSwatch look={seriesLook(index)} />;
}

/** Everything a kind of chart needs to draw itself, in the plot's own pixels. */
interface Drawing {
  readonly labels: readonly string[];
  readonly series: readonly FiguresChartSeries[];
  readonly slot: number;
  readonly width: number;
  readonly height: number;
  readonly yOf: (value: number) => number;
}

function Plot(props: FiguresChartProps): ReactNode {
  const { kind, labels, series } = props;
  const root = useRef<HTMLDivElement>(null);
  const width = useWidthOf(root);
  const scale = scaleOf(kind, series, labels.length);
  const ticks = tickWords(scale.ticks);
  const axisWidth = Math.max(...ticks.map(roomFor)) + TICK_GAP_PX;
  const room = Math.max(1, width - axisWidth);
  const slot = Math.max(room / labels.length, leastSlot(kind, series.length));
  const plotWidth = slot * labels.length;
  const scrolls = plotWidth > room + 0.5;
  const under = kind === "line" || scale.from < 0 ? FIGURE_EDGE_PX : BARE_EDGE_PX;
  const height = FIGURE_EDGE_PX + SCALE_HEIGHT_PX + under;
  const drawing: Drawing = {
    labels,
    series,
    slot,
    width: plotWidth,
    height,
    yOf: placesOn(scale),
  };
  return (
    <div ref={root} className="figures-plot">
      <div className="figures-axis" style={{ width: axisWidth }} aria-hidden="true">
        {ticks.map((words, index) => (
          <span key={index} style={{ top: drawing.yOf(scale.ticks[index]!) }}>
            {words}
          </span>
        ))}
      </div>
      <div
        className="figures-scroller"
        {...(scrolls && { role: "region", "aria-label": props.title, tabIndex: 0 })}
      >
        <div role="img" aria-label={summaryOf(props)} style={{ width: plotWidth }}>
          <div className="figures-area" style={{ height }}>
            {scale.ticks.map((tick) => (
              <i
                key={tick}
                className={tick === 0 ? "figures-grid zero" : "figures-grid"}
                style={{ top: drawing.yOf(tick) }}
              />
            ))}
            {kind === "bar" && <Bars {...drawing} />}
            {kind === "stacked-bar" && <StackedBars {...drawing} />}
            {kind === "line" && <Lines {...drawing} />}
            <HoverColumns kind={kind} {...drawing} />
          </div>
          <Labels labels={labels} slot={slot} />
        </div>
      </div>
    </div>
  );
}

function Bars({ labels, series, slot, yOf }: Drawing): ReactNode {
  const pitch = Math.min(BAR_MOST_PX + BAR_GAP_PX, (slot * SLOT_FILLED) / series.length);
  const width = Math.max(1, pitch - (pitch > PATTERN_LEAST_PX / 2 ? BAR_GAP_PX : 0));
  const figureRoom = series.length === 1 ? slot : pitch;
  const withFigures = series.every(({ values }) => figuresFit(values, figureRoom));
  return labels.map((_, label) =>
    series.map(({ values }, index) => {
      const value = values[label]!;
      const middle = (label + 0.5) * slot + (index - (series.length - 1) / 2) * pitch;
      const end = yOf(drawable(value));
      return (
        <div key={`${label}:${index}`}>
          <BarPart index={index} middle={middle} width={width} from={yOf(0)} to={end} />
          {withFigures && (
            <Figure value={value} x={middle} y={value < 0 ? end + 2 : end - FIGURE_HEIGHT_PX} />
          )}
        </div>
      );
    }),
  );
}

function StackedBars({ labels, series, slot, yOf }: Drawing): ReactNode {
  const width = Math.min(BAR_MOST_PX + 16, slot * SLOT_FILLED);
  return labels.map((_, label) => {
    const middle = (label + 0.5) * slot;
    const values = series.map((one) => one.values[label]!);
    return stackOf(values.map(drawable)).map(({ from, to }, index) => {
      const value = values[index]!;
      const size = Math.abs(yOf(to) - yOf(from));
      const fits = size >= FIGURE_HEIGHT_PX + 4 && figuresFit([value], width);
      return (
        <div key={`${label}:${index}`}>
          <BarPart index={index} middle={middle} width={width} from={yOf(from)} to={yOf(to)} />
          {fits && (
            <Figure
              value={value}
              x={middle}
              y={(yOf(from) + yOf(to) - FIGURE_HEIGHT_PX) / 2}
              onBar
            />
          )}
        </div>
      );
    });
  });
}

function BarPart({
  index,
  middle,
  width,
  from,
  to,
}: {
  readonly index: number;
  readonly middle: number;
  readonly width: number;
  readonly from: number;
  readonly to: number;
}): ReactNode {
  if (from === to) return null;
  const size = Math.abs(to - from);
  return (
    <span
      className={`figures-bar ${chartLookClass(seriesLook(index))}`}
      style={{
        left: middle - width / 2,
        width,
        top: Math.min(from, to),
        // One pixel stays between two parts of a stack.
        height: Math.max(1, size - 1),
      }}
    />
  );
}

function Lines({ labels, series, slot, width, height, yOf }: Drawing): ReactNode {
  const xOf = (label: number): number => (label + 0.5) * slot;
  const [first] = series;
  const withFigures = series.length === 1 && figuresFit(first!.values, slot);
  return (
    <>
      <svg width={width} height={height}>
        {series.map(({ values }, index) => (
          <FiguresLine
            key={index}
            index={index}
            points={values.map((value, label) => ({ x: xOf(label), y: yOf(drawable(value)) }))}
            markerEvery={Math.ceil(MARKERS_APART_PX / slot)}
          />
        ))}
      </svg>
      {withFigures &&
        labels.map((_, label) => {
          const value = first!.values[label]!;
          const y = yOf(drawable(value));
          return (
            <Figure
              key={label}
              value={value}
              x={xOf(label)}
              y={isDip(first!.values, label) ? y + 6 : y - FIGURE_HEIGHT_PX - 5}
            />
          );
        })}
    </>
  );
}

function Figure({
  value,
  x,
  y,
  onBar = false,
}: {
  readonly value: number;
  readonly x: number;
  readonly y: number;
  readonly onBar?: boolean;
}): ReactNode {
  return (
    <span
      className={onBar ? "figures-figure on-bar" : "figures-figure"}
      style={{ left: x, top: y }}
    >
      {shortFigureWords(value)}
    </span>
  );
}

/** Over the whole height, so a label's figures show wherever the pointer is above it. */
function HoverColumns({
  kind,
  labels,
  series,
  slot,
}: Drawing & Pick<FiguresChartProps, "kind">): ReactNode {
  return labels.map((label, index) => (
    <div key={index} className="figures-column" style={{ left: index * slot, width: slot }}>
      <Tooltip
        content={
          <span className="figures-tooltip">
            <strong>{label}</strong>
            {series.map(({ name, values }, one) => (
              <span key={one}>
                {series.length > 1 && <SeriesSwatch kind={kind} index={one} />}
                <span>
                  {name}: {figureWords(values[index]!)}
                </span>
              </span>
            ))}
          </span>
        }
      >
        <i />
      </Tooltip>
    </div>
  ));
}

function Labels({
  labels,
  slot,
}: {
  readonly labels: readonly string[];
  readonly slot: number;
}): ReactNode {
  const { labels: placed, all } = placeLabels(labels, slot);
  return (
    <div className={all ? "figures-labels all" : "figures-labels"}>
      {placed.map(({ index, left, width }) => (
        <span key={index} style={{ marginLeft: left, width }}>
          {labels[index]}
        </span>
      ))}
    </div>
  );
}

function scaleOf(
  kind: FiguresChartProps["kind"],
  series: readonly FiguresChartSeries[],
  labels: number,
): FiguresScale {
  const drawn = series.map(({ values }) => values.map(drawable));
  if (kind !== "stacked-bar") {
    return figuresScale(drawn.flat(), { mayLeaveZeroOut: kind === "line" });
  }
  const ends = Array.from({ length: labels }, (_, label) =>
    stackOf(drawn.map((values) => values[label]!)).map(({ to }) => to),
  );
  return figuresScale(ends.flat());
}

function placesOn({ from, to }: FiguresScale): (value: number) => number {
  return (value) => FIGURE_EDGE_PX + ((to - value) / (to - from)) * SCALE_HEIGHT_PX;
}

/** Under this a slot's bars couldn't be told apart, so the chart scrolls sideways instead. */
function leastSlot(kind: FiguresChartProps["kind"], series: number): number {
  if (kind === "line") return LINE_SLOT_LEAST_PX;
  if (series === 1) return BAR_LEAST_PX / SLOT_FILLED;
  const side = kind === "bar" ? series : 1;
  return (side * (PATTERN_LEAST_PX + BAR_GAP_PX)) / SLOT_FILLED;
}

function figuresFit(values: readonly number[], room: number): boolean {
  return values.every((value) => roomFor(shortFigureWords(value)) + FIGURE_GAP_PX <= room);
}

/** Whether the line comes down to a point and goes up from it, so its figure stands clear under it. */
function isDip(values: readonly number[], index: number): boolean {
  const value = values[index]!;
  const before = values[index - 1] ?? value;
  const after = values[index + 1] ?? value;
  return before >= value && after >= value && before + after > 2 * value;
}

function summaryOf({ kind, title, labels, series }: FiguresChartProps): string {
  const across = labels.length === 1 ? labels[0]! : `${labels[0]!} to ${labels.at(-1)!}`;
  const ranges = series.map(({ name, values }) => {
    const least = figureWords(Math.min(...values));
    const most = figureWords(Math.max(...values));
    return least === most ? `${name}: ${least}` : `${name}: from ${least} to ${most}`;
  });
  return `${KIND_WORDS[kind]}, ${title}. ${across}. ${ranges.join("; ")}.`;
}
