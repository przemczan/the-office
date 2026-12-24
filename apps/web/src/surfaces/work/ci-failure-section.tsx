import { useQuery } from "@tanstack/react-query";
import type { TaskCiFailureRun } from "@the-office/contracts";
import { Alert, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { ciRunQueries } from "../../api/ci-runs.ts";
import { shortCommit } from "../../shell/code-host-words.ts";
import { momentWords } from "../../shell/time.ts";
import { NOT_THE_CODES, WHAT_TO_DO } from "./ci-run-words.ts";

/**
 * The failed CI runs a Task was made for: the one it was opened for, those that joined it, whether
 * CI passed since, and why it isn't the code's when the Planner said so. Nothing shows for a Task
 * no failed CI run opened.
 */
export function CiFailureSection({ taskId }: { readonly taskId: string }): ReactNode {
  const failure = useQuery(ciRunQueries.taskFailure(taskId)).data?.failure;
  if (!failure) return null;
  const { workflow, runs, passedSince, notTheCodes } = failure;
  return (
    <section className="task-record-section" aria-label="CI failure">
      <div className="task-record-section-head">
        <h3 className="task-record-section-title task-record-section-title-icon">
          <Icon name="activity" size={13} />
          CI failure
        </h3>
      </div>
      {notTheCodes !== null && (
        <Alert tone="warning" title={NOT_THE_CODES}>
          {notTheCodes.reason}
          <br />
          <strong>{WHAT_TO_DO}:</strong> {notTheCodes.toDo}
        </Alert>
      )}
      <dl className="bug-rows ci-failure-facts">
        <div className="bug-row">
          <dt>Workflow</dt>
          <dd>{workflow}</dd>
        </div>
        <div className="bug-row">
          <dt>Passed since</dt>
          <dd>
            {passedSince === null ? (
              <span className="task-quiet">No run has passed since</span>
            ) : (
              <span className="ci-failure-passed">
                Run #{passedSince.number} passed,{" "}
                <time dateTime={passedSince.at}>{momentWords(passedSince.at)}</time>
              </span>
            )}
          </dd>
        </div>
      </dl>
      <ul className="ci-failure-runs" aria-label="Failed CI runs">
        {runs.map((run, index) => (
          <li key={`${run.runId}-${run.attempt}`}>
            <FailedRun run={run} how={index === 0 ? "Opened for" : "Joined by"} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FailedRun({
  run,
  how,
}: {
  readonly run: TaskCiFailureRun;
  readonly how: string;
}): ReactNode {
  return (
    <>
      <div className="ci-failure-run">
        <span>{how}</span>
        <a className="ci-run-link" href={run.url} target="_blank" rel="noopener noreferrer">
          #{run.number}
          <Icon name="external-link" size={12} />
        </a>
        {run.attempt > 1 && <span className="ci-run-attempt">attempt {run.attempt}</span>}
        <span className="ci-failure-ref">{run.branch}</span>
        <span className="ci-failure-ref">{shortCommit(run.commit)}</span>
        <time className="ci-run-attempt" dateTime={run.recordedAt}>
          {momentWords(run.recordedAt)}
        </time>
      </div>
      {run.jobs === null || run.jobs.length === 0 ? (
        <p className="task-quiet">The code host didn&apos;t say which jobs failed.</p>
      ) : (
        <ul className="ci-failure-jobs" aria-label={`Failed jobs of #${run.number}`}>
          {run.jobs.map(({ name, failedSteps }, index) => (
            // Jobs of a matrix can share a name.
            <li key={index}>
              {name}
              {failedSteps.length > 0 && `: ${failedSteps.join(", ")}`}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
