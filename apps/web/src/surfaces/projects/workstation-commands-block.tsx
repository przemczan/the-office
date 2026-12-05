import { useQuery } from "@tanstack/react-query";
import type { CommandOutcome, Project, WorkstationCommandRun } from "@the-office/contracts";
import { Badge } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { namedTimeWords } from "../../shell/time.ts";
import type { Tone } from "../../shell/tone-words.ts";
import { runSummary } from "./environment-labels.ts";
import { ProjectBlock } from "./project-block.tsx";

const OUTCOME_WORDS: Readonly<Record<CommandOutcome, { tone: Tone; label: string }>> = {
  passed: { tone: "success", label: "Passed" },
  failed: { tone: "danger", label: "Failed" },
  "could-not-run": { tone: "danger", label: "Could not run" },
  "timed-out": { tone: "warning", label: "Timed out" },
  stopped: { tone: "warning", label: "Stopped" },
};

export const NO_WORKSTATION_COMMANDS = "No Workstation command has run for this Project yet.";
export const ALLOWED_BY_AUTHORITY = "Allowed by their Authority";

/**
 * The Project's Workstation commands: the shell commands an Agent ran on the workstation through
 * The Office to repair its environment, newest first (spec §5.5).
 */
export function WorkstationCommandsBlock({ project }: { readonly project: Project }): ReactNode {
  const runs = useQuery(projectQueries.workstationCommands(project.id));
  return (
    <ProjectBlock
      icon="terminal"
      title="Workstation commands"
      note="Commands an Agent ran on the workstation through The Office to repair this Project's environment, such as installing a missing toolchain."
    >
      {runs.error && (
        <p className="project-block-error" role="alert">
          {runs.error.message}
        </p>
      )}
      {runs.data?.length === 0 && <p className="project-block-text">{NO_WORKSTATION_COMMANDS}</p>}
      {runs.data !== undefined && runs.data.length > 0 && (
        <ul className="environment-checks" aria-label="Workstation commands">
          {runs.data.map((run) => (
            <RunLine key={run.id} run={run} />
          ))}
        </ul>
      )}
    </ProjectBlock>
  );
}

function RunLine({ run }: { readonly run: WorkstationCommandRun }): ReactNode {
  const outputId = useId();
  const [showing, setShowing] = useState(false);
  const outcome = OUTCOME_WORDS[run.outcome];
  return (
    <li className="environment-check workstation-command">
      <span />
      <span className="environment-check-label">
        <code className="environment-check-command">{run.commandLine}</code>
        <Badge tone={outcome.tone} dot>
          {outcome.label}
        </Badge>
      </span>
      <span className="environment-check-meta">
        <span className="environment-check-detail">
          {namedTimeWords(run.startedAt)} · Asked by {run.askedBy.name} ·{" "}
          {run.approvedBy === undefined ? ALLOWED_BY_AUTHORITY : `Approved by ${run.approvedBy}`}
        </span>
        <span className="environment-check-detail">
          {runSummary(run)}
          {run.exitCode !== undefined && run.outcome !== "failed"
            ? `, exit code ${run.exitCode}`
            : ""}
        </span>
        {run.output !== "" && (
          <button
            type="button"
            className="environment-check-toggle"
            aria-expanded={showing}
            aria-controls={outputId}
            onClick={() => setShowing(!showing)}
          >
            {showing ? "Hide the output" : "Show the output"}
          </button>
        )}
      </span>
      {run.output !== "" && showing && (
        <pre id={outputId} className="environment-check-output" aria-label="Output">
          {run.output}
        </pre>
      )}
    </li>
  );
}
