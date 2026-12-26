import { Card, ProgressBar } from "@the-office/ui";
import type { ReactNode } from "react";
import { tokensShort } from "../../shell/conversation/context-words.ts";
import { capReadingsOf, type CapReading } from "../../shell/usage-cap/cap-readings.ts";
import type { TriedExperiment } from "./experiment-try-words.ts";

/** From this share of the tries, and of the tries in a row with nothing better, a bar is amber. */
const TRIES_NEARLY_SPENT = 0.9;
const IN_A_ROW_NEARLY_SPENT = 0.8;

/** What the Experiment spent of what ends or holds it (spec screens/experiments.md, "Budget card"). */
export function ExperimentBudgetCard({
  tried: { experiment, progress },
}: {
  readonly tried: TriedExperiment;
}): ReactNode {
  const { tries, tokens, endAfterNothingBetter, gaveWay } = experiment;
  const { finished, tokensSpent, nothingBetterInARow, end } = progress;
  const done = finished.length;
  const window = end ? undefined : windowNearestItsCap(experiment);
  return (
    <section aria-label="Budget" className="experiment-budget">
      <Card title="Budget">
        <div className="experiment-measures">
          <Measure
            label="Tries"
            value={tries === null ? `${done}, no limit` : `${done} of ${tries}`}
            used={done}
            limit={tries}
            nearlySpent={!end && tries !== null && done >= tries * TRIES_NEARLY_SPENT}
          />
          <Measure
            label="Tokens"
            value={
              tokens === null
                ? `${tokensShort(tokensSpent)}, no limit`
                : `${tokensShort(tokensSpent)} of ${tokensShort(tokens)}`
            }
            used={tokensSpent}
            limit={tokens}
          />
          {endAfterNothingBetter !== null && (
            <Measure
              label="In a row with nothing better"
              value={`${nothingBetterInARow} of ${endAfterNothingBetter}`}
              used={nothingBetterInARow}
              limit={endAfterNothingBetter}
              nearlySpent={
                !end && nothingBetterInARow >= endAfterNothingBetter * IN_A_ROW_NEARLY_SPENT
              }
            />
          )}
          {window && (
            <Measure
              label={`${window.label}, held at ${window.cap}%`}
              value={`${Math.round(window.used)}%`}
              used={window.used}
              limit={100}
              nearlySpent={window.used >= window.cap}
              capAt={window.cap}
            />
          )}
        </div>
        {!end && gaveWay > 0 && (
          <p className="experiment-hint">
            Gave way {gaveWay === 1 ? "once" : `${gaveWay} times`} so far. No finished try was lost.
          </p>
        )}
        {end && <p className="experiment-hint">Scoring uses no tokens.</p>}
      </Card>
    </section>
  );
}

function Measure({
  label,
  value,
  used,
  limit,
  nearlySpent = false,
  capAt,
}: {
  readonly label: string;
  readonly value: string;
  readonly used: number;
  /** Null for none, which leaves the bar empty. */
  readonly limit: number | null;
  readonly nearlySpent?: boolean;
  /** Where the usage cap stands on the bar, in %. */
  readonly capAt?: number;
}): ReactNode {
  return (
    <div className="experiment-measure" role="group" aria-label={label}>
      <ProgressBar
        label={label}
        valueLabel={value}
        value={limit === null ? 0 : Math.min(used, limit)}
        max={limit ?? 1}
        tone={nearlySpent ? "warning" : "neutral"}
      />
      {capAt !== undefined && (
        <span className="experiment-measure-cap" style={{ left: `${capAt}%` }} aria-hidden="true" />
      )}
    </div>
  );
}

/** The engine's window, or its Daily cap, with the least left before the usage cap holds it. */
function windowNearestItsCap({
  engine,
  usageCap,
}: TriedExperiment["experiment"]): (CapReading & { readonly used: number }) | undefined {
  return capReadingsOf(engine ? [engine] : [], usageCap)
    .flatMap((reading) => (reading.used === null ? [] : [{ ...reading, used: reading.used }]))
    .toSorted((one, other) => other.used / other.cap - one.used / one.cap)[0];
}
