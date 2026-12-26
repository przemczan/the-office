import type {
  Experiment,
  ExperimentFinalCheckRun,
  ExperimentStart,
  ExperimentStartRun,
  Project,
} from "@the-office/contracts";
import { Alert, Badge, Button, Card, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { durationWords } from "../../shell/time.ts";
import { useClock } from "../../shell/use-clock.ts";
import { ONLY_USERS_SEE_THIS } from "./experiment-final-check-words.ts";
import { FinalRunResult } from "./experiment-final-run-result.tsx";
import { OnlyUsers } from "./experiment-only-users.tsx";
import { RunOutput, RunOutputFold } from "./experiment-run-output.tsx";
import {
  checkWords,
  couldNotStartWords,
  figureWords,
  runName,
  varyingWords,
} from "./experiment-words.ts";

/** The start: its score, every run with what it gave and printed, and each check's result. */
export function ExperimentStartCard({
  experimentId,
  start,
  finalRun,
  project,
}: {
  readonly experimentId: string;
  readonly start: ExperimentStart;
  /** The final check on the start; null before it, undefined with no final check. */
  readonly finalRun: ExperimentFinalCheckRun | null | undefined;
  readonly project: Project | undefined;
}): ReactNode {
  const { commit, score, scoredAt, runs, checks } = start;
  const scoresSoFar = runs.filter(({ readings }) => readings.some(({ check }) => check === null));
  const next = runs.findIndex(({ state }) => state === "to-come");
  return (
    <Card
      title="The start"
      subtitle={`The code as it is, before any change${commit === null ? "" : `, at ${commit.slice(0, 10)}`}.`}
    >
      <div className="experiment-start">
        {score && (
          <p className="experiment-start-score">
            <b>{figureWords(score)}</b>
            <span>
              {scoredAt === null ? "The score of the runs so far" : "The starting score"}.
              {/* One run alone can't tell. */}
              {scoresSoFar.length > 1 && ` ${varyingWords(score)}.`}
            </span>
          </p>
        )}
        <ul className="experiment-start-lines" aria-label="Runs of the start">
          {runs.map((run, index) => (
            <RunLine
              key={index}
              experimentId={experimentId}
              run={run}
              start={start}
              isNext={index === next}
            />
          ))}
        </ul>
        {(checks.length > 0 || finalRun !== undefined) && (
          <ul className="experiment-start-lines" aria-label="Checks at the start">
            {checks.map(({ check, state, number }, index) => (
              <li key={index}>
                <span className="experiment-start-name">{checkWords(check, project)}</span>
                {number && <b>{figureWords(number)}</b>}
                <CheckBadge state={state} />
              </li>
            ))}
            {finalRun !== undefined && (
              <li data-private>
                <span className="experiment-start-name">
                  Final check
                  <OnlyUsers words={ONLY_USERS_SEE_THIS} />
                </span>
                <FinalRunAtStart start={start} run={finalRun} />
              </li>
            )}
          </ul>
        )}
      </div>
    </Card>
  );
}

const CHECK_BADGES = {
  passed: { tone: "success", words: "Passed" },
  failed: { tone: "danger", words: "Didn't pass" },
  "to-come": { tone: "neutral", words: "Not run" },
} as const;

function CheckBadge({
  state,
}: {
  readonly state: ExperimentStart["checks"][number]["state"];
}): ReactNode {
  const { tone, words } = CHECK_BADGES[state];
  return (
    <Badge size="sm" tone={tone}>
      {words}
    </Badge>
  );
}

/** How the final check went on the start; its card has why it failed. */
function FinalRunAtStart({
  start,
  run,
}: {
  readonly start: ExperimentStart;
  readonly run: ExperimentFinalCheckRun | null;
}): ReactNode {
  if (run && run.state !== "to-come") return <FinalRunResult run={run} />;
  return <span>{start.failure ? "Not run" : "Then"}</span>;
}

function RunLine({
  experimentId,
  run,
  start,
  isNext,
}: {
  readonly experimentId: string;
  readonly run: ExperimentStartRun;
  readonly start: ExperimentStart;
  readonly isNext: boolean;
}): ReactNode {
  const name = runName(run);
  return (
    <li>
      <span className="experiment-start-name">
        {name}
        <code>{run.commandLine}</code>
      </span>
      <RunResult run={run} start={start} isNext={isNext} />
      {run.id !== null && run.endedAt !== null && (
        <RunOutputFold output={experimentQueries.runOutput(experimentId, run.id)} name={name} />
      )}
    </li>
  );
}

/** What a run gave: its numbers, or how it went. */
function RunResult({
  run: { state, kind, readings, startedAt, exitCode },
  start,
  isNext,
}: {
  readonly run: ExperimentStartRun;
  readonly start: ExperimentStart;
  readonly isNext: boolean;
}): ReactNode {
  switch (state) {
    case "to-come":
      if (start.failure) return <span>Not run</span>;
      return <span>{isNext ? "Next" : "Then"}</span>;
    case "running":
      return (
        <span className="experiment-start-running">
          <Icon name="loader-circle" size={12} />
          {startedAt === null ? "Running" : <TimeSoFar since={startedAt} />}
        </span>
      );
    case "failed":
      return (
        <Badge size="sm" tone="danger">
          {exitCode === null || exitCode === 0 ? "Failed" : `Exited with code ${exitCode}`}
        </Badge>
      );
    case "done": {
      if (readings.length === 0) return <span>{kind === "check" ? "Passed" : "Done"}</span>;
      return (
        <span className="experiment-start-readings">
          {readings.map((reading) => (
            <span key={reading.check ?? "score"}>
              {reading.check !== null && kind === "score" && `${labelOf(start, reading.check)} `}
              <b>{figureWords(reading)}</b>
            </span>
          ))}
        </span>
      );
    }
  }
}

function labelOf({ checks }: ExperimentStart, place: number): string {
  const check = checks[place]?.check;
  return check?.kind === "must-not-get-worse" ? check.label : "";
}

/** "3 min so far", counting up. */
export function TimeSoFar({ since }: { readonly since: string }): ReactNode {
  const now = useClock();
  return `${durationWords(now.getTime() - Date.parse(since))} so far`;
}

/** Why the last start failed, with its command and the end of its output, and the way on. */
export function CouldNotStartAlert({
  experiment: { id, start },
  onChange,
}: {
  readonly experiment: Experiment;
  readonly onChange: () => void;
}): ReactNode {
  const title = couldNotStartWords(start);
  if (title === undefined || !start?.failure) return null;
  const { runId, labelNotFound } = start.failure;
  const run = start.runs.find((each) => runId !== null && each.id === runId);
  return (
    <Alert
      tone="danger"
      title={title}
      action={
        <Button size="sm" variant="secondary" onClick={onChange}>
          {labelNotFound === null ? "Change the set-up" : "Change the label"}
        </Button>
      }
    >
      {run?.id && (
        <div className="experiment-could-not-start">
          <p>
            {runName(run)}, <code>{run.commandLine}</code>
            {run.exitCode === null ? "" : `, exited with ${run.exitCode}`}. Its output ends with:
          </p>
          <RunOutput output={experimentQueries.runOutput(id, run.id)} name={runName(run)} />
        </div>
      )}
    </Alert>
  );
}
