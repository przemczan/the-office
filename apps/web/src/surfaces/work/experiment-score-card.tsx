import { Card } from "@the-office/ui";
import type { ReactNode } from "react";
import { ScoresByTry } from "./experiment-chart.tsx";
import {
  asSentence,
  differenceWords,
  scoreKindWords,
  standingWords,
  type TriedExperiment,
} from "./experiment-try-words.ts";
import { figureWords } from "./experiment-words.ts";

/** The start's score beside the best, and every try between (spec screens/experiments.md). */
export function ExperimentScoreCard({
  tried,
  openNumber,
  onOpen,
}: {
  readonly tried: TriedExperiment;
  readonly openNumber: number | undefined;
  readonly onOpen: (number: number) => void;
}): ReactNode {
  const { best, end } = tried.progress;
  const soFar = end ? "" : " so far";
  return (
    <section aria-label="Score" className="experiment-score">
      <Card title="Score">
        <div className="experiment-score-top">
          <StartToBest tried={tried} />
          <p>
            {best
              ? `Try ${best.number} is the best${soFar}: ${asSentence(best.change)}`
              : `No try was kept${soFar}, so the start is still the best.`}
          </p>
        </div>
        <ScoresByTry tried={tried} openNumber={openNumber} onOpen={onOpen} />
        <p className="experiment-hint">{scoreKindWords(tried)}</p>
      </Card>
    </section>
  );
}

/** "61.2 s → 41.8 s" with "−31.7%", or the start's score alone while nothing beat it. */
export function StartToBest({
  tried: { start, progress },
}: {
  readonly tried: TriedExperiment;
}): ReactNode {
  const { best } = progress;
  if (!best) return <b className="experiment-figure">{figureWords(start)}</b>;
  const difference = differenceWords(best.standing, start.value);
  return (
    <>
      <b className="experiment-figure">
        <span className="experiment-figure-from">{figureWords(start)} →</span>{" "}
        {standingWords(best.standing, start.unit)}
      </b>
      {difference !== undefined && <span className="experiment-better-by">{difference}</span>}
    </>
  );
}
