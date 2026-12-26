import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { Experiment, Project } from "@the-office/contracts";
import { Alert, Badge, Button, EmptyState, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { projectQueries } from "../../api/projects.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { NewExperimentWindow } from "./experiment-setup-window.tsx";
import {
  EXPERIMENTS_HEAD_LINE,
  NEVER_STARTED,
  NO_EXPERIMENT_IN_PROJECTS_SHOWN,
  STATE_NAMES,
} from "./experiment-words.ts";
import "./experiments.css";

/**
 * Work › Experiments (spec screens/experiments.md): the Drafts of the Projects shown, the one
 * changed last on top, and New Experiment. Nothing is drawn until the Experiments are read.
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
  const drafts = shown.filter(({ state }) => state === "draft");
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
      {drafts.length > 0 && (
        <section className="experiments-group" aria-labelledby="experiment-drafts">
          <h3 id="experiment-drafts">
            Drafts <span className="board-count">{drafts.length.toLocaleString("en-US")}</span>
          </h3>
          <ul className="experiments-list">
            {drafts.map((experiment) => (
              <li key={experiment.id}>
                <ExperimentRow experiment={experiment} projects={projects} />
              </li>
            ))}
          </ul>
        </section>
      )}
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

function ExperimentRow({
  experiment: { id, title, state, projectId },
  projects,
}: {
  readonly experiment: Experiment;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  return (
    <article className="experiment-row" aria-label={title}>
      <div className="experiment-row-title">
        <Link to="/work/experiments/$experimentId" params={{ experimentId: id }}>
          <Icon name="flask-conical" size={14} />
          {title}
        </Link>
        <Badge tone="neutral">{STATE_NAMES[state]}</Badge>
      </div>
      <div className="experiment-meta">
        <ProjectChip projectId={projectId} projects={projects} />
        <span>{NEVER_STARTED}</span>
      </div>
    </article>
  );
}
