import type { ExperimentTry, ExperimentTryRun } from "@the-office/contracts";
import { Fragment, type ReactNode } from "react";
import { bestBefore, standingWords, type TriedExperiment } from "./experiment-try-words.ts";
import { figureWords } from "./experiment-words.ts";

/** How far from the scale's ends its lowest and highest run stand, in %. */
const SCALE_EDGE = 5;

/**
 * A try's score beside what it was held against: the best as kept, or, while the score varies, the
 * best run again beside it, every run a dot on one scale.
 */
export function ExperimentTryScore({
  tried,
  shown: { number, score, best, standing },
  runs,
}: {
  readonly tried: TriedExperiment;
  readonly shown: ExperimentTry;
  readonly runs: readonly ExperimentTryRun[];
}): ReactNode {
  if (!score) return null;
  const against = bestBefore(number, tried);
  const againstName = against.isStart ? "The start" : "The best then";
  if (!best?.varying && !score.varying && !(best && tried.progress.varying)) {
    return (
      <Section>
        <dl className="experiment-held-against">
          <dt>{againstName}</dt>
          <dd>{standingWords(against.standing, tried.start.unit)}</dd>
          <dt>This try</dt>
          <dd>{figureWords(score)}</dd>
        </dl>
      </Section>
    );
  }
  const own = scoresOf(runs, false);
  const lines = [
    ...(best
      ? [{ name: `${againstName}, run beside it`, measured: best, scores: scoresOf(runs, true) }]
      : []),
    { name: "This try", measured: score, scores: own },
  ];
  const place = scaleOf(lines.flatMap(({ measured, scores }) => [measured.value, ...scores]));
  return (
    <Section>
      <div className="experiment-runs">
        {lines.map(({ name, measured, scores }) => (
          <Fragment key={name}>
            <span>{name}</span>
            <span
              className={`experiment-run-dots${measured === score ? " own" : ""}`}
              role="img"
              aria-label={`Runs: ${scores.map((value) => figureWords({ value, unit: measured.unit })).join(", ")}`}
            >
              {scores.map((value, index) => (
                <i key={index} style={{ left: `${place(value)}%` }} />
              ))}
              <u style={{ left: `${place(measured.value)}%` }} />
            </span>
            <b>{standingWords(measured.value, measured.unit)}</b>
          </Fragment>
        ))}
      </div>
      <p className="experiment-hint">
        {own.length > 1 && `The line is the median of ${own.length} runs. `}
        {standing !== null &&
          `Beside the start, ${standingWords(score.value, score.unit)} stands at ${standingWords(standing, tried.start.unit)}.`}
      </p>
    </Section>
  );
}

function Section({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <section aria-label="Score of the try">
      <h4>Score</h4>
      {children}
    </section>
  );
}

function scoresOf(runs: readonly ExperimentTryRun[], ofBest: boolean): number[] {
  return runs
    .filter((run) => run.kind === "score" && run.ofBest === ofBest)
    .flatMap(({ readings }) => readings)
    .flatMap(({ check, value }) => (check === null ? [value] : []));
}

/** Where each value stands on a scale that holds them all, in %. */
function scaleOf(values: readonly number[]): (value: number) => number {
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  return (value) =>
    range === 0 ? 50 : SCALE_EDGE + ((value - low) / range) * (100 - 2 * SCALE_EDGE);
}
