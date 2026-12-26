import { Link, useNavigate } from "@tanstack/react-router";
import type { ExperimentTry, Project } from "@the-office/contracts";
import { Badge, Card, Icon } from "@the-office/ui";
import { useEffect, useRef, type ReactNode } from "react";
import { ExperimentOpenTry } from "./experiment-open-try.tsx";
import {
  differenceWords,
  isBetter,
  standingWords,
  tryChangeWords,
  tryMark,
  type TriedExperiment,
} from "./experiment-try-words.ts";
import { figureWords } from "./experiment-words.ts";

/**
 * The try that shows while none was opened: the best, else the last finished, else the running one,
 * else the one the Experiment ended during.
 */
export function firstOpenTry(
  { progress }: TriedExperiment,
  tries: readonly ExperimentTry[],
): number | undefined {
  return (
    progress.best?.number ??
    progress.finished.at(-1)?.number ??
    progress.running?.number ??
    tries.at(-1)?.number
  );
}

/**
 * The tries as they came, beside the open one (spec screens/experiments.md, "Tries tab"). The
 * address names the try a user opened, so it stays open as others come in.
 */
export function ExperimentTriesTab({
  tried,
  tries,
  openedNumber,
  project,
}: {
  readonly tried: TriedExperiment;
  readonly tries: readonly ExperimentTry[];
  /** The try the address names; undefined while the user opened none. */
  readonly openedNumber: number | undefined;
  readonly project: Project | undefined;
}): ReactNode {
  const { id } = tried.experiment;
  const openNumber = openedNumber ?? firstOpenTry(tried, tries);
  const openTry = useRef<HTMLDivElement>(null);
  const shownNumber = useRef(openedNumber);
  useEffect(() => {
    if (shownNumber.current === openedNumber) return;
    shownNumber.current = openedNumber;
    // Opened from its dot above, or from the list while read down another, it starts out of sight.
    const top = openTry.current?.getBoundingClientRect().top ?? 0;
    const isOutOfSight = top < 0 || top > window.innerHeight;
    if (openedNumber !== undefined && isOutOfSight) {
      openTry.current?.scrollIntoView({ block: "start" });
    }
  }, [openedNumber]);
  return (
    <div className={`experiment-tries${openedNumber === undefined ? "" : " opened"}`}>
      <Card padding="none">
        <div className="experiment-tries-panes">
          <section className="experiment-tries-list" aria-labelledby="experiment-tries-head">
            <h3 id="experiment-tries-head">As they came</h3>
            <ol>
              <li>
                <StartRow tried={tried} />
              </li>
              {tries.map((each) => (
                <li key={each.number}>
                  <TryRow tried={tried} shown={each} isOpen={each.number === openNumber} />
                </li>
              ))}
            </ol>
          </section>
          <div className="experiment-open-try" ref={openTry}>
            <Link
              className="link-button experiment-all-tries"
              to="/work/experiments/$experimentId"
              params={{ experimentId: id }}
              resetScroll={false}
            >
              <Icon name="chevron-left" size={14} />
              All tries
            </Link>
            {openNumber !== undefined && (
              <ExperimentOpenTry
                key={openNumber}
                tried={tried}
                number={openNumber}
                listed={tries.find(({ number }) => number === openNumber)}
                project={project}
              />
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

/** Opens a try of the Experiment by its address, leaving the page where it is scrolled to. */
export function useOpenTry(experimentId: string): (number: number) => void {
  const navigate = useNavigate();
  return (number) =>
    void navigate({
      to: "/work/experiments/$experimentId/tries/$tryNumber",
      params: { experimentId, tryNumber: String(number) },
      resetScroll: false,
    });
}

/** The start among the tries, at its own score and with its runs; it opens nothing. */
function StartRow({
  tried: { experiment, start },
}: {
  readonly tried: TriedExperiment;
}): ReactNode {
  const scores = (experiment.start?.runs ?? []).flatMap(({ readings }) =>
    readings.filter(({ check }) => check === null).map(figureWords),
  );
  return (
    <div className="experiment-try-row start">
      <span />
      <span className="experiment-try-figure">
        <b>{figureWords(start)}</b>
      </span>
      <span className="experiment-try-words">
        The start
        <small>
          {scores.length === 1 ? "1 run" : `${scores.length} runs`}: {scores.join(", ")}
        </small>
      </span>
    </div>
  );
}

function TryRow({
  tried: { experiment, start },
  shown,
  isOpen,
}: {
  readonly tried: TriedExperiment;
  readonly shown: ExperimentTry;
  readonly isOpen: boolean;
}): ReactNode {
  const { number, standing, why } = shown;
  const mark = tryMark(shown);
  const difference = standing === null ? undefined : differenceWords(standing, start.value);
  return (
    <Link
      className={`experiment-try-row${isOpen ? " open" : ""}`}
      to="/work/experiments/$experimentId/tries/$tryNumber"
      params={{ experimentId: experiment.id, tryNumber: String(number) }}
      resetScroll={false}
      aria-current={isOpen ? "true" : undefined}
    >
      <span className="experiment-try-number">
        <span className="visually-hidden">Try </span>
        {number}
      </span>
      <span className="experiment-try-figure">
        <b>{standing === null ? "–" : standingWords(standing, start.unit)}</b>
        {standing !== null && difference !== undefined && (
          <span
            className={isBetter(experiment.better, standing, start.value) ? "better" : undefined}
          >
            {difference}
          </span>
        )}
      </span>
      <span className="experiment-try-words">
        {tryChangeWords(shown)}
        {why !== null && <small>{why}</small>}
      </span>
      <Badge size="sm" tone={mark.tone}>
        {mark.words}
      </Badge>
    </Link>
  );
}
