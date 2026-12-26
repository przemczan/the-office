import { useQuery } from "@tanstack/react-query";
import type { Experiment, ExperimentTryRun } from "@the-office/contracts";
import { Alert, FoldButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { scoreLineIn } from "./experiment-try-words.ts";

/** The end of what a run of a try printed, folded, with the line its score was read from marked. */
export function ExperimentTryOutput({
  experiment,
  run,
}: {
  readonly experiment: Experiment;
  readonly run: ExperimentTryRun;
}): ReactNode {
  const [unfolded, setUnfolded] = useState(false);
  const name = `Output of ${run.commandName}`;
  return (
    <section aria-label={name}>
      <FoldButton unfolded={unfolded} onClick={() => setUnfolded(!unfolded)}>
        {name}
      </FoldButton>
      {unfolded && <Output name={name} experiment={experiment} run={run} />}
    </section>
  );
}

function Output({
  name,
  experiment,
  run,
}: {
  readonly name: string;
  readonly experiment: Experiment;
  readonly run: ExperimentTryRun;
}): ReactNode {
  const { data, error } = useQuery(experimentQueries.runOutput(experiment.id, run.id));
  if (error) return <Alert tone="danger" title={error.message} />;
  if (!data) return null;
  if (data.removed) {
    return <p className="task-quiet">Its output was removed 30 days after the Experiment ended.</p>;
  }
  if (data.output.trim() === "") return <p className="task-quiet">It printed nothing.</p>;
  const lines = data.output.split(/\r\n|\n|\r/);
  const hasScore = run.readings.some(({ check }) => check === null);
  const scoreLine = hasScore ? scoreLineIn(lines, experiment.scoreLabel) : -1;
  return (
    <pre className="experiment-try-output" tabIndex={0} role="group" aria-label={name}>
      {scoreLine === -1 ? (
        data.output
      ) : (
        <>
          {lines.slice(0, scoreLine).map((line) => `${line}\n`)}
          <mark>{lines[scoreLine]}</mark>
          {lines.slice(scoreLine + 1).map((line) => `\n${line}`)}
        </>
      )}
    </pre>
  );
}
