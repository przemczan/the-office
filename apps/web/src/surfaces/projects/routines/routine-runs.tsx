import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Routine, RoutineRun, RoutineRuns as RunsRead } from "@the-office/contracts";
import { Badge, Button, Card, FoldButton, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { routineQueries, runRoutineNow, useRoutineChange } from "../../../api/routines.ts";
import { CardTitle } from "../../../shell/card-parts.tsx";
import { RefusalAlert, refusalReasons } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { RunResultBadge } from "./routine-parts.tsx";
import {
  FINDING_HOW_WORDS,
  findingCountsWords,
  NEWEST_RUNS_KEPT,
  nextLooksFromWords,
  publishedAs,
  ranNowToast,
  runCostWords,
  runDueWords,
  runName,
  runReasons,
  runsRowsOf,
  whyNotRunNow,
} from "./routine-run-words.ts";

/** Each merged commit's page on the code host, by the commit. */
type CommitUrls = RunsRead["commitUrls"];

/** Starts a run by hand, held off with why while its last Task is open or it isn't confirmed. */
export function RunNow({ routine }: { readonly routine: Routine }): ReactNode {
  const showToast = useToast();
  const running = useRoutineChange(() => runRoutineNow(routine.id));
  const why = whyNotRunNow(routine);
  return (
    <Button
      size="sm"
      variant="secondary"
      iconLeft={<Icon name="play" size={14} />}
      loading={running.isPending}
      title={why}
      disabled={why !== undefined || running.isPending}
      onClick={() =>
        running.mutate(undefined, {
          onSuccess: (run) => showToast(ranNowToast(routine.title, run)),
          onError: (error) =>
            showToast(`${routine.title} didn't run: ${refusalReasons(error).join(" ")}`),
        })
      }
    >
      Run now
    </Button>
  );
}

/** Its open Task: linked, with its state and what holds it. */
export function OpenTaskLine({ run }: { readonly run: RoutineRun }): ReactNode {
  return (
    <p className="routine-open-task" role="group" aria-label="Its open Task">
      <RunResultBadge result={run.result} />
      <TaskLink task={run.task} />
      <Reasons of={run} />
    </p>
  );
}

/** The card Runs (spec: project-page.md, "An open Routine"): the runs kept, newest first. */
export function RoutineRuns({ routine }: { readonly routine: Routine }): ReactNode {
  const read = useQuery(routineQueries.runs(routine.id));
  const since = read.data?.nextLooksFrom;
  const commitUrls = read.data?.commitUrls ?? {};
  const nextLooks = since ? <p className="routine-note">{nextLooksFromWords(since)}</p> : null;
  return (
    <Card title={<CardTitle icon="history">Runs</CardTitle>}>
      {read.error && <RefusalAlert title="Its runs can't be read" error={read.error} />}
      {read.data?.runs.length === 0 && (
        <p className="routine-text">
          No runs yet.
          {!routine.on && " It starts at its first due time after you confirm it and switch it on."}
        </p>
      )}
      {read.data && read.data.runs.length > 0 && (
        <>
          <ul className="routine-runs" aria-label={`Runs of ${routine.title}`}>
            {runsRowsOf(read.data.runs).map((row, index) => {
              const under = index === 0 ? nextLooks : null;
              return row.kind === "run" ? (
                <RunRow key={row.run.id} run={row.run} commitUrls={commitUrls} under={under} />
              ) : (
                // By its oldest run, so it stays open as the next one is Skipped too.
                <SkippedRuns
                  key={row.runs.at(-1)?.id}
                  runs={row.runs}
                  commitUrls={commitUrls}
                  under={under}
                />
              );
            })}
          </ul>
          <p className="routine-note">{NEWEST_RUNS_KEPT}</p>
        </>
      )}
    </Card>
  );
}

function SkippedRuns({
  runs,
  commitUrls,
  under,
}: {
  readonly runs: readonly RoutineRun[];
  readonly commitUrls: CommitUrls;
  readonly under: ReactNode;
}): ReactNode {
  const [unfolded, setUnfolded] = useState(false);
  return (
    <>
      <li className="routine-run-skipped">
        <FoldButton unfolded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {runs.length} runs skipped
        </FoldButton>
        {under}
      </li>
      {unfolded && runs.map((run) => <RunRow key={run.id} run={run} commitUrls={commitUrls} />)}
    </>
  );
}

function RunRow({
  run,
  commitUrls,
  under,
}: {
  readonly run: RoutineRun;
  readonly commitUrls: CommitUrls;
  readonly under?: ReactNode;
}): ReactNode {
  return (
    <li className="routine-run">
      <span className="routine-run-head">
        <RunResultBadge result={run.result} />
        <strong>{runName(run)}</strong>
        <span className="routine-note">{runDueWords(run)}</span>
        <span className="routine-note routine-run-cost">{runCostWords(run)}</span>
      </span>
      <span className="routine-run-outcome">
        <WhatCameOfIt run={run} commitUrls={commitUrls} />
      </span>
      {run.findings.length > 0 && <RunFindings run={run} />}
      {under}
    </li>
  );
}

function WhatCameOfIt({
  run,
  commitUrls,
}: {
  readonly run: RoutineRun;
  readonly commitUrls: CommitUrls;
}): ReactNode {
  const { result, task } = run;
  switch (result.kind) {
    case "skipped":
      return result.openTask ? (
        <>
          <TaskLink task={result.openTask} /> was still open.
        </>
      ) : (
        "Its last Task was still open."
      );
    case "could-not-start":
      return <Reasons of={run} />;
    case "published": {
      const { published } = result;
      const words = publishedAs(published);
      const url = published.pullRequestUrl ?? commitUrls[published.commit];
      return (
        <>
          <TaskLink task={task} />
          {url === undefined ? (
            <span>{words}</span>
          ) : (
            <a href={url} target="_blank" rel="noreferrer">
              {words}
            </a>
          )}
        </>
      );
    }
    default:
      return (
        <>
          <TaskLink task={task} />
          <Reasons of={run} />
        </>
      );
  }
}

function RunFindings({ run }: { readonly run: RoutineRun }): ReactNode {
  return (
    <div className="routine-run-findings">
      <span className="routine-note">{findingCountsWords(run.findings)}</span>
      <ul aria-label={`Findings of run ${run.number}`}>
        {run.findings.map(({ how, task }) => (
          <li key={task.id}>
            <Badge size="sm" tone={FINDING_HOW_WORDS[how].tone}>
              {FINDING_HOW_WORDS[how].label}
            </Badge>
            <TaskLink task={task} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The Task a run made; it can be gone, such as with a Project removed. */
function TaskLink({ task }: { readonly task: RoutineRun["task"] }): ReactNode {
  if (task === null) return "Its Task is gone";
  return (
    <Link to="/tasks/$taskId" params={{ taskId: task.id }}>
      {task.title}
    </Link>
  );
}

function Reasons({ of: { result } }: { readonly of: RoutineRun }): ReactNode {
  return runReasons(result).map((reason) => (
    <span key={reason} className="routine-note">
      {reason}
    </span>
  ));
}
