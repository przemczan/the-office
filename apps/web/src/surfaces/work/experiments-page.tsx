import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { Experiment, Project } from "@the-office/contracts";
import { Alert, Badge, Button, EmptyState, Icon } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { projectQueries } from "../../api/projects.ts";
import { tokensShort } from "../../shell/conversation/context-words.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { isGoingOn } from "../../shell/work/work-section-counts.ts";
import { ScoresInSmall } from "./experiment-chart.tsx";
import { StartToBest } from "./experiment-score-card.tsx";
import { NewExperimentWindow } from "./experiment-setup-window.tsx";
import { triedExperiment } from "./experiment-try-words.ts";
import {
  doingWords,
  EXPERIMENTS_HEAD_LINE,
  NO_EXPERIMENT_IN_PROJECTS_SHOWN,
  RESULT_NAMES,
  RESULT_TONES,
  STATE_NAMES,
  STATE_TONES,
  triesSpentWords,
} from "./experiment-words.ts";
import { lastEndedFirst } from "./last-ended-first.ts";
import "./experiments.css";
import "./experiment-tries.css";

/**
 * Work › Experiments (spec screens/experiments.md): those going on in the Projects shown, the one
 * started first on top, their Drafts, the one changed last on top, those Ended, the last one on top,
 * and New Experiment. Nothing is drawn until the Experiments are read.
 */
export function ExperimentsPage(): ReactNode {
  const list = useQuery(experimentQueries.list());
  const projects = useQuery(projectQueries.list()).data;
  const projectFilter = useProjectFilter();
  const navigate = useNavigate();
  const [settingUp, setSettingUp] = useState(false);
  if (list.error) {
    return (
      <div className="experiments-page">
        <Alert tone="danger" title={list.error.message} />
      </div>
    );
  }
  if (!list.data) return <div className="experiments-page" />;
  const { experiments } = list.data;
  const shown = experiments.filter(({ projectId }) => projectFilter.shows([projectId]));
  const goingOn = shown.filter(isGoingOn).toSorted(byStart);
  const drafts = shown.filter(({ state }) => state === "draft");
  const ended = shown.filter(({ state }) => state === "ended").toSorted(byEnd);
  const newExperiment = (
    <Button size="sm" iconLeft={<Icon name="plus" size={14} />} onClick={() => setSettingUp(true)}>
      New Experiment
    </Button>
  );
  return (
    <div className="experiments-page">
      {experiments.length === 0 ? (
        <EmptyState
          icon="flask-conical"
          title="No Experiments yet"
          description="One helps when a command can measure what is better, such as a time or a size, but nobody knows the way there."
          action={newExperiment}
        />
      ) : (
        <div className="experiments-head">
          <span className="experiments-line">{EXPERIMENTS_HEAD_LINE}</span>
          {newExperiment}
        </div>
      )}
      {experiments.length > 0 && shown.length === 0 && (
        <p className="experiments-line">{NO_EXPERIMENT_IN_PROJECTS_SHOWN}</p>
      )}
      <ExperimentsGroup name="Going on" experiments={goingOn} projects={projects} />
      <ExperimentsGroup name="Drafts" experiments={drafts} projects={projects} />
      <ExperimentsGroup name="Ended" experiments={ended} projects={projects} />
      <InOtherProjectsNote
        count={experiments.length - shown.length}
        one="Experiment"
        many="Experiments"
      />
      {settingUp && (
        <NewExperimentWindow
          onSaved={({ id }) =>
            void navigate({ to: "/work/experiments/$experimentId", params: { experimentId: id } })
          }
          onClose={() => setSettingUp(false)}
        />
      )}
    </div>
  );
}

function byStart(one: Experiment, other: Experiment): number {
  return (one.start?.startedAt ?? "").localeCompare(other.start?.startedAt ?? "");
}

function byEnd(one: Experiment, other: Experiment): number {
  return lastEndedFirst(
    { endedAt: one.progress?.end?.at ?? null },
    { endedAt: other.progress?.end?.at ?? null },
  );
}

/** One group with its count, left out while empty. */
function ExperimentsGroup({
  name,
  experiments,
  projects,
}: {
  readonly name: string;
  readonly experiments: readonly Experiment[];
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const headingId = useId();
  if (experiments.length === 0) return null;
  return (
    <section className="experiments-group" aria-labelledby={headingId}>
      <h3 id={headingId}>
        {name} <span className="board-count">{experiments.length.toLocaleString("en-US")}</span>
      </h3>
      <ul className="experiments-list">
        {experiments.map((experiment) => (
          <li key={experiment.id}>
            <ExperimentRow experiment={experiment} projects={projects} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ExperimentRow({
  experiment,
  projects,
}: {
  readonly experiment: Experiment;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const { id, title, state, projectId, progress } = experiment;
  const result = progress?.end?.result;
  return (
    <article className="experiment-row" aria-label={title}>
      <div className="experiment-row-words">
        <div className="experiment-row-title">
          <Link to="/work/experiments/$experimentId" params={{ experimentId: id }}>
            <Icon name="flask-conical" size={14} />
            {title}
          </Link>
          <Badge tone={result ? RESULT_TONES[result] : STATE_TONES[state]}>
            {result ? RESULT_NAMES[result] : STATE_NAMES[state]}
          </Badge>
        </div>
        <div className="experiment-meta">
          <ProjectChip projectId={projectId} projects={projects} />
          <span>{doingWords(experiment)}</span>
        </div>
      </div>
      <RowScores experiment={experiment} />
    </article>
  );
}

/** What the tries came to so far, at a row's end once one has finished. */
function RowScores({ experiment }: { readonly experiment: Experiment }): ReactNode {
  const tried = triedExperiment(experiment);
  if (!tried || tried.progress.finished.length === 0) return null;
  const { best, tokensSpent } = tried.progress;
  return (
    <>
      <ScoresInSmall tried={tried} />
      <div className="experiment-row-figures">
        <StartToBest tried={tried} />
        {!best && <span>nothing better</span>}
      </div>
      <div className="experiment-row-figures spent">
        <b className="experiment-figure">{triesSpentWords(experiment)}</b>
        <span className="experiment-row-tokens">{tokensShort(tokensSpent)} tokens</span>
      </div>
    </>
  );
}
