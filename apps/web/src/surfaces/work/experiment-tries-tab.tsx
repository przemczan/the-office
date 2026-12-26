import { Link, useNavigate } from "@tanstack/react-router";
import type {
  ExperimentFinalCheckAnswer,
  ExperimentFinalCheckRun,
  ExperimentTry,
  Project,
} from "@the-office/contracts";
import { Badge, Card, Icon, SegmentedControl } from "@the-office/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { finalRunOf } from "./experiment-final-check-words.ts";
import { FinalRunResult } from "./experiment-final-run-result.tsx";
import { ExperimentOpenTry } from "./experiment-open-try.tsx";
import { placesOf, triesInOrder, type TriesOrder } from "./experiment-ranking.ts";
import { MakeTaskWindow } from "./experiment-task-window.tsx";
import {
  differenceWords,
  isBetter,
  standingWords,
  tryChangeWords,
  tryMark,
  type TriedExperiment,
} from "./experiment-try-words.ts";
import { figureWords } from "./experiment-words.ts";

const ORDER_NAMES: Readonly<Record<TriesOrder, string>> = {
  ranking: "Ranking",
  "as-they-came": "As they came",
};

/**
 * The tries, ranked or as they came, beside the open one (spec screens/experiments.md, "Tries tab"). The
 * address names the try a user opened, so it stays open as others come in.
 */
export function ExperimentTriesTab({
  tried,
  tries,
  finalCheck,
  openedNumber,
  openNumber,
  project,
}: {
  readonly tried: TriedExperiment;
  readonly tries: readonly ExperimentTry[];
  readonly finalCheck: ExperimentFinalCheckAnswer | undefined;
  /** The try the address names; undefined while the user opened none. */
  readonly openedNumber: number | undefined;
  /** The try that shows: the opened one, else the one that shows by itself. */
  readonly openNumber: number | undefined;
  readonly project: Project | undefined;
}): ReactNode {
  const { id } = tried.experiment;
  const [order, setOrder] = useState<TriesOrder>("ranking");
  /** The try its window makes a Task from, which stays while a better one opens behind it. */
  const [taskFromTry, setTaskFromTry] = useState<number>();
  const places = placesOf(tried, tries);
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
            <div className="experiment-tries-head">
              <h3 id="experiment-tries-head">{ORDER_NAMES[order]}</h3>
              <SegmentedControl
                size="sm"
                options={[
                  { value: "ranking", label: ORDER_NAMES.ranking },
                  { value: "as-they-came", label: ORDER_NAMES["as-they-came"] },
                ]}
                value={order}
                onChange={(chosen) => setOrder(chosen === "ranking" ? chosen : "as-they-came")}
              />
            </div>
            <ol>
              {triesInOrder(tried, tries, order).map((each) =>
                each === "start" ? (
                  <li key="start">
                    <StartRow tried={tried} finalRun={finalRunOf(finalCheck, null)} />
                  </li>
                ) : (
                  <li key={each.number}>
                    <TryRow
                      tried={tried}
                      shown={each}
                      place={places.get(each.number)}
                      finalRun={finalRunOf(finalCheck, each.number)}
                      isOpen={each.number === openNumber}
                    />
                  </li>
                ),
              )}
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
                place={places.get(openNumber)}
                ranked={places.size}
                finalCheck={finalCheck}
                listed={tries.find(({ number }) => number === openNumber)}
                project={project}
                onMakeTask={() => setTaskFromTry(openNumber)}
              />
            )}
          </div>
        </div>
      </Card>
      {taskFromTry !== undefined && (
        <MakeTaskWindow
          experiment={tried.experiment}
          number={taskFromTry}
          project={project}
          onClose={() => setTaskFromTry(undefined)}
        />
      )}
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
  finalRun,
}: {
  readonly tried: TriedExperiment;
  readonly finalRun: ExperimentFinalCheckRun | undefined;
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
        <FinalScore run={finalRun} />
      </span>
    </div>
  );
}

function TryRow({
  tried: { experiment, start },
  shown,
  place,
  finalRun,
  isOpen,
}: {
  readonly tried: TriedExperiment;
  readonly shown: ExperimentTry;
  /** Undefined until it is finished. */
  readonly place: number | undefined;
  readonly finalRun: ExperimentFinalCheckRun | undefined;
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
        {place !== undefined && (
          <>
            <span className="visually-hidden">Place </span>
            {place}
          </>
        )}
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
        <small>{why === null ? `Try ${number}` : `Try ${number}: ${why}`}</small>
        <FinalScore run={finalRun} />
      </span>
      <Badge size="sm" tone={mark.tone}>
        {mark.words}
      </Badge>
    </Link>
  );
}

/** What came of the final check, on a row's own line: users alone see it. */
function FinalScore({ run }: { readonly run: ExperimentFinalCheckRun | undefined }): ReactNode {
  if (!run) return null;
  return (
    <span data-private className="experiment-try-final">
      Final check <FinalRunResult run={run} />
    </span>
  );
}
