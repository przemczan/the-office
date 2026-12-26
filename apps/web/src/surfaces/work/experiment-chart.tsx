import { Icon } from "@the-office/ui";
import type { CSSProperties, ReactNode } from "react";
import { chartTicks, scoresChart, type ScoresChart } from "./experiment-chart-shape.ts";
import { standingWords, TRY_RESULT_NAMES, type TriedExperiment } from "./experiment-try-words.ts";
import { figureWords } from "./experiment-words.ts";

/** How close the start's and the best's labels may stand, in % of the chart's height. */
const LABELS_APART = 16;

/**
 * The scores of the tries: the best in steps, the start as a dashed line and a dot per try, which
 * opens it (spec screens/experiments.md, "Score card").
 */
export function ScoresByTry({
  tried: { experiment, start, progress },
  openNumber,
  onOpen,
}: {
  readonly tried: TriedExperiment;
  readonly openNumber: number | undefined;
  readonly onOpen: (number: number) => void;
}): ReactNode {
  const { finished, running, best } = progress;
  const triesAreOver = progress.end !== null || progress.inFinalCheck;
  const { better, tries } = experiment;
  const done = finished.length;
  const chart = scoresChart(
    start.value,
    finished,
    triesAreOver ? 1 : (tries ?? done + (running ? 1 : 0)),
  );
  const { x, y, last } = chart;
  const left = triesAreOver || tries === null ? 0 : Math.max(tries - done, 0);
  const bestAt = y(best?.standing ?? start.value);
  return (
    <>
      <div className="experiment-chart" role="group" aria-label="Scores by try">
        {left > 0 && (
          <div className={`experiment-chart-left ${better}`} style={{ left: `${x(last)}%` }}>
            {left} left
          </div>
        )}
        <ChartLines chart={chart} start={start.value} isBeaten={best !== null} />
        <span className="experiment-chart-label" style={{ top: `${y(start.value)}%` }}>
          {figureWords(start)}
          <br />
          start
        </span>
        {best && (
          <span
            className="experiment-chart-label"
            style={{ top: `${labelPlace(bestAt, y(start.value))}%` }}
          >
            <b>{standingWords(best.standing, start.unit)}</b>
            best
          </span>
        )}
        {chartTicks(chart.slots).map((number) => (
          <span key={number} className="experiment-chart-tick" style={{ left: `${x(number)}%` }}>
            {number}
          </span>
        ))}
        {finished.map(({ number, result, standing }) => {
          const score = standing === null ? [] : [standingWords(standing, start.unit)];
          const said = [`Try ${number}`, ...score, TRY_RESULT_NAMES[result]].join(", ");
          return (
            <button
              key={number}
              type="button"
              className={`experiment-dot ${result}${number === openNumber ? " open" : ""}`}
              style={at(x(number), y(standing))}
              aria-label={said}
              aria-pressed={number === openNumber}
              title={said}
              onClick={() => onOpen(number)}
            >
              {standing === null ? <Icon name="x" size={12} /> : <i />}
            </button>
          );
        })}
        {running && (
          <span
            className="experiment-dot now"
            style={at(x(Math.min(last + 1, chart.slots)), bestAt)}
            title={`Try ${running.number}, being ${running.state === "making" ? "made" : "scored"}`}
          >
            <i />
          </span>
        )}
      </div>
      <ul className="experiment-legend" aria-label="Marks of the chart">
        <li>
          <span className="experiment-dot kept">
            <i />
          </span>
          Kept
        </li>
        <li>
          <span className="experiment-dot">
            <i />
          </span>
          Undone
        </li>
        <li>
          <span className="experiment-dot">
            <Icon name="x" size={12} />
          </span>
          No score
        </li>
        <li>
          <span className="experiment-legend-start" />
          Start
        </li>
        <li className="experiment-legend-better">
          {better === "lower" ? "Lower" : "Higher"} is better
        </li>
      </ul>
    </>
  );
}

/** The chart in small, at the end of a row of the list; the figures beside it say the same. */
export function ScoresInSmall({ tried }: { readonly tried: TriedExperiment }): ReactNode {
  const { start, progress } = tried;
  return (
    <div className="experiment-chart-small">
      <ChartLines
        chart={scoresChart(start.value, progress.finished)}
        start={start.value}
        isBeaten={progress.best !== null}
      />
    </div>
  );
}

function ChartLines({
  chart: { y, bestLine, gain },
  start,
  isBeaten,
}: {
  readonly chart: ScoresChart;
  readonly start: number;
  readonly isBeaten: boolean;
}): ReactNode {
  return (
    <svg
      className="experiment-chart-lines"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polygon className="gain" points={gain} />
      <line className="start" x1="0" x2="100" y1={y(start)} y2={y(start)} />
      {isBeaten && <polyline className="best" points={bestLine} />}
    </svg>
  );
}

function at(left: number, top: number): CSSProperties {
  return { left: `${left}%`, top: `${top}%` };
}

/** The best's label, moved off the start's when the two scores stand too close to read. */
function labelPlace(best: number, start: number): number {
  if (Math.abs(best - start) >= LABELS_APART) return best;
  const away = best < start ? -LABELS_APART : LABELS_APART;
  // Within the chart: past an edge it goes to the start's other side.
  const place = start + away;
  return place < 0 || place > 100 ? start - away : place;
}
