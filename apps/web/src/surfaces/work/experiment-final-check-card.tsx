import type {
  Experiment,
  ExperimentFinalCheckAnswer,
  ExperimentFinalCheckRun,
  Project,
} from "@the-office/contracts";
import { Alert, Button, Card } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { experimentQueries, stopFinalCheck, useExperimentChange } from "../../api/experiments.ts";
import { useToast } from "../../shell/toasts.tsx";
import { CorrectFinalCheckWindow } from "./experiment-final-check-window.tsx";
import {
  finalCheckFootWords,
  ONLY_USERS_SEE_THIS,
  whyFinalCheckNotRun,
} from "./experiment-final-check-words.ts";
import { FinalRunResult } from "./experiment-final-run-result.tsx";
import { OnlyUsers } from "./experiment-only-users.tsx";
import { ExperimentReasons } from "./experiment-reasons.tsx";
import { RunOutputFold } from "./experiment-run-output.tsx";
import { asSentence, standingWords, type TriedExperiment } from "./experiment-try-words.ts";
import { experimentReasons } from "./experiment-words.ts";

/**
 * How the final check went on the start and the best tries, private whole (spec
 * screens/experiments.md, "Final check card").
 */
export function ExperimentFinalCheckCard({
  experiment,
  tried,
  finalCheck,
  project,
}: {
  readonly experiment: Experiment;
  /** Undefined before the first try, as when the final check kept the start from going through. */
  readonly tried: TriedExperiment | undefined;
  readonly finalCheck: ExperimentFinalCheckAnswer;
  readonly project: Project | undefined;
}): ReactNode {
  const [correcting, setCorrecting] = useState(false);
  const showToast = useToast();
  const stopping = useExperimentChange(stopFinalCheck);
  const { atStart, atEnd, isAskedFor, canRun, problems } = finalCheck;
  const runs = atEnd ?? (atStart ? [atStart] : []);
  const notRun = tried && whyFinalCheckNotRun(tried, finalCheck);
  return (
    <section data-private aria-label="Final check">
      <Card
        title="Final check"
        subtitle={<OnlyUsers words={ONLY_USERS_SEE_THIS} />}
        actions={
          <>
            {canRun && (
              <Button size="sm" variant="secondary" onClick={() => setCorrecting(true)}>
                Change…
              </Button>
            )}
            {isAskedFor && (
              <Button
                size="sm"
                variant="secondary"
                loading={stopping.isPending}
                onClick={() =>
                  stopping.mutate(experiment.id, {
                    onSuccess: () => showToast("The final check stopped."),
                  })
                }
              >
                Stop
              </Button>
            )}
          </>
        }
      >
        <div className="experiment-start">
          {stopping.error && (
            <ExperimentReasons
              title="The final check wasn't stopped"
              reasons={experimentReasons(stopping.error)}
            />
          )}
          {canRun && problems.length > 0 && (
            <ExperimentReasons title="It can't run as it is" reasons={problems} />
          )}
          {notRun !== undefined && <p className="dialog-text">{notRun}</p>}
          {isAskedFor && atEnd === null && (
            <p className="dialog-text">It waits for its turn, and begins by itself.</p>
          )}
          {runs.length > 0 && (
            <ul className="experiment-start-lines" aria-label="Final scores">
              {runs.map((run) => (
                <FinalRunLine key={run.id} experimentId={experiment.id} run={run} tried={tried} />
              ))}
            </ul>
          )}
          {tried && notRun === undefined && (
            <p className="experiment-hint">{finalCheckFootWords(tried, finalCheck)}</p>
          )}
        </div>
      </Card>
      {correcting && canRun && (
        <CorrectFinalCheckWindow
          experiment={experiment}
          finalCheck={finalCheck}
          project={project}
          onClose={() => setCorrecting(false)}
        />
      )}
    </section>
  );
}

function FinalRunLine({
  experimentId,
  run,
  tried,
}: {
  readonly experimentId: string;
  readonly run: ExperimentFinalCheckRun;
  readonly tried: TriedExperiment | undefined;
}): ReactNode {
  const { id, tryNumber, endedAt, failure } = run;
  const name = tryNumber === null ? "The start" : `Try ${tryNumber}`;
  const standing = tried?.progress.finished.find(({ number }) => number === tryNumber)?.standing;
  return (
    <li>
      <span className="experiment-start-name">
        {name}
        {tryNumber === null && <small>the final score to beat</small>}
        {tried && typeof standing === "number" && (
          <small>scored {standingWords(standing, tried.start.unit)}</small>
        )}
      </span>
      <FinalRunResult run={run} />
      {endedAt !== null && (
        <RunOutputFold
          output={experimentQueries.finalCheckOutput(experimentId, id)}
          name={`the final check on ${tryNumber === null ? "the start" : `try ${tryNumber}`}`}
        />
      )}
      {failure && (
        <div className="experiment-final-failure">
          <Alert tone="warning" title={asSentence(failure.reason)}>
            {failure.commandLine !== null && <code>{failure.commandLine}</code>}
          </Alert>
        </div>
      )}
    </li>
  );
}
