import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type {
  ExperimentFinalCheckAnswer,
  ExperimentTry,
  ExperimentTryDetail,
  ExperimentTryTask,
  Project,
} from "@the-office/contracts";
import { Alert, Badge, Button, Icon, type BadgeProps } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { BlockLoader } from "../../shell/block-loader.tsx";
import { TaskStateBadge } from "../../shell/work/task-state-badge.tsx";
import { finalRunOf, ONLY_USERS_SEE_THIS } from "./experiment-final-check-words.ts";
import { FinalRunResult } from "./experiment-final-run-result.tsx";
import { OnlyUsers } from "./experiment-only-users.tsx";
import { canBecomeTask } from "./experiment-ranking.ts";
import { MakeTaskWindow } from "./experiment-task-window.tsx";
import { ExperimentTryChanges } from "./experiment-try-changes.tsx";
import { ExperimentTryOutput } from "./experiment-try-output.tsx";
import { ExperimentTryScore } from "./experiment-try-score.tsx";
import {
  asSentence,
  tryChangeWords,
  tryMark,
  type TriedExperiment,
} from "./experiment-try-words.ts";
import { commandName, figureWords } from "./experiment-words.ts";

/** One try whole: what it changed and why, its score, checks, changes and output. */
export function ExperimentOpenTry({
  tried,
  number,
  place,
  ranked,
  finalCheck,
  listed,
  project,
}: {
  readonly tried: TriedExperiment;
  readonly number: number;
  /** Its place in the ranking; undefined until it is finished. */
  readonly place: number | undefined;
  /** How many tries have a place. */
  readonly ranked: number;
  readonly finalCheck: ExperimentFinalCheckAnswer | undefined;
  /** The list's copy, which shows until the try's own is read. */
  readonly listed: ExperimentTry | undefined;
  readonly project: Project | undefined;
}): ReactNode {
  const { data: detail, error } = useQuery(experimentQueries.oneTry(tried.experiment.id, number));
  const [makingTask, setMakingTask] = useState(false);
  const shown = detail ?? listed;
  if (!shown) {
    if (error) return <Alert tone="danger" title={error.message} />;
    return <BlockLoader shape="text" label={`Loading try ${number}…`} />;
  }
  const mark = tryMark(shown);
  return (
    <article className="experiment-try" aria-label={`Try ${number}`}>
      <header>
        <div className="experiment-try-top">
          <Badge size="sm" tone={mark.tone}>
            {mark.words}
          </Badge>
          <span>Try {number}</span>
          {place !== undefined && (
            <span>
              {place === 1 && shown.standing !== null
                ? "Best score"
                : `Place ${place} of ${ranked}`}
            </span>
          )}
          {canBecomeTask(shown) && (
            <Button
              size="sm"
              className="experiment-try-make-task"
              iconLeft={<Icon name="plus" size={14} />}
              onClick={() => setMakingTask(true)}
            >
              Make a Task
            </Button>
          )}
        </div>
        <h3>{tryChangeWords(shown)}</h3>
      </header>
      {shown.task && <TaskOfTry task={shown.task} />}
      <WhyAlert shown={shown} />
      {shown.reason !== "" && <p className="experiment-try-reason">{shown.reason}</p>}
      <ExperimentTryScore tried={tried} shown={shown} runs={detail?.runs ?? []} />
      <FinalScore number={number} finalCheck={finalCheck} />
      {shown.state !== "making" && (
        <>
          <Checks tried={tried} shown={shown} project={project} />
          <ExperimentTryChanges tried={tried} shown={shown} />
        </>
      )}
      {detail && <Output tried={tried} detail={detail} />}
      {error && <Alert tone="danger" title={error.message} />}
      {makingTask && (
        <MakeTaskWindow
          experiment={tried.experiment}
          number={number}
          project={project}
          onClose={() => setMakingTask(false)}
        />
      )}
    </article>
  );
}

/** The Task made from it, with that Task's state. */
function TaskOfTry({ task }: { readonly task: ExperimentTryTask }): ReactNode {
  return (
    <p className="experiment-try-task">
      <Icon name="list-checks" size={14} />
      <span className="visually-hidden">Its Task: </span>
      <Link to="/tasks/$taskId" params={{ taskId: task.id }}>
        {task.title}
      </Link>
      <TaskStateBadge state={task.state} size="sm" />
    </p>
  );
}

/** Its final score beside the start's, once the final check comes to it; users alone see it. */
function FinalScore({
  number,
  finalCheck,
}: {
  readonly number: number;
  readonly finalCheck: ExperimentFinalCheckAnswer | undefined;
}): ReactNode {
  const run = finalRunOf(finalCheck, number);
  if (!run) return null;
  const startsScore = finalRunOf(finalCheck, null)?.score;
  return (
    <section data-private aria-label="Final check">
      <h4>Final check</h4>
      <div className="experiment-final-score">
        <FinalRunResult run={run} />
        {startsScore && <span>the start has {figureWords(startsScore)}</span>}
        <OnlyUsers words={ONLY_USERS_SEE_THIS} />
      </div>
      {run.failure && <p className="experiment-hint">{asSentence(run.failure.reason)}</p>}
    </section>
  );
}

function WhyAlert({ shown: { state, result, why } }: { readonly shown: ExperimentTry }): ReactNode {
  if (state === "not-finished") {
    return (
      <Alert title="Not finished">The Experiment ended during it, so it counts for nothing.</Alert>
    );
  }
  if (why === null) return null;
  const noScore = result === "no-score";
  return (
    <Alert
      tone={noScore ? "warning" : "neutral"}
      title={noScore ? "No score, so undone" : "Undone"}
    >
      {asSentence(why)}
    </Alert>
  );
}

function Output({
  tried,
  detail,
}: {
  readonly tried: TriedExperiment;
  readonly detail: ExperimentTryDetail;
}): ReactNode {
  const own = detail.runs.filter(({ ofBest, endedAt }) => !ofBest && endedAt !== null);
  // The run that failed says why the try has no score; else the last one that gave a score.
  const run =
    own.find(({ state }) => state === "failed") ?? own.findLast(({ kind }) => kind === "score");
  return run && <ExperimentTryOutput experiment={tried.experiment} run={run} />;
}

const CHECK_MARKS: Readonly<
  Record<
    ExperimentTry["checks"][number]["state"],
    { readonly tone: NonNullable<BadgeProps["tone"]>; readonly words: string }
  >
> = {
  passed: { tone: "success", words: "Passed" },
  failed: { tone: "warning", words: "Didn't pass" },
  "no-worse": { tone: "success", words: "No worse" },
  "got-worse": { tone: "warning", words: "Got worse" },
  "not-run": { tone: "neutral", words: "Not run" },
};

/** Each check with its number at the start and in the try; those of a try that lost weren't run. */
function Checks({
  tried: { experiment },
  shown,
  project,
}: {
  readonly tried: TriedExperiment;
  readonly shown: ExperimentTry;
  readonly project: Project | undefined;
}): ReactNode {
  const atStart = experiment.start?.checks ?? [];
  if (atStart.length === 0) return null;
  return (
    <section aria-label="Checks">
      <h4>Checks</h4>
      <ul className="experiment-start-lines">
        {atStart.map(({ check, commandName: name, number: before }, place) => {
          const { state, number: now } = shown.checks[place] ?? { state: "not-run", number: null };
          const mark = CHECK_MARKS[state];
          const mustPass = check.kind === "must-pass";
          return (
            <li key={place}>
              <span className="experiment-start-name">
                {mustPass ? (name ?? commandName(project, check.command)) : check.label}
              </span>
              <span>
                {before && now
                  ? `${figureWords(before)} → ${figureWords(now)}`
                  : mustPass
                    ? "Must pass"
                    : "Must not get worse"}
              </span>
              <Badge size="sm" tone={mark.tone}>
                {mark.words}
              </Badge>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
