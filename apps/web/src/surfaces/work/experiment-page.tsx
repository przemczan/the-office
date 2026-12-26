import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type { Experiment, Project } from "@the-office/contracts";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  Tabs,
  type MenuItem,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ApiError } from "../../api/api-client.ts";
import {
  copyExperiment,
  experimentQueries,
  removeExperiment,
  useExperimentChange,
} from "../../api/experiments.ts";
import { projectQueries } from "../../api/projects.ts";
import { useCopyText } from "../../shell/copy-text.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { dayOf } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { ExperimentSetupFacts } from "./experiment-setup-facts.tsx";
import { ChangeSetupWindow } from "./experiment-setup-window.tsx";
import { COPIED_AS_A_DRAFT, NEVER_STARTED, setUpByWords, STATE_NAMES } from "./experiment-words.ts";
import "./work.css";
import "./experiments.css";

/**
 * An Experiment's page (spec screens/experiments.md, "An Experiment's page"), whatever the Project
 * filter: its head, its control bar and its set-up.
 */
export function ExperimentPage(): ReactNode {
  const { experimentId } = useParams({ from: "/work/experiments/$experimentId" });
  const experiment = useQuery(experimentQueries.one(experimentId));
  const projects = useQuery(projectQueries.list()).data;
  usePageHeading({
    title: experiment.data?.title ?? "Work",
    parent: { label: "Experiments", to: "/work/experiments" },
    crumb: experiment.data?.title,
  });
  if (experiment.error) return <MissingExperiment error={experiment.error} />;
  if (!experiment.data) return <div className="experiment-page" />;
  return <ExperimentShown experiment={experiment.data} projects={projects} />;
}

function ExperimentShown({
  experiment,
  projects,
}: {
  readonly experiment: Experiment;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const [changing, setChanging] = useState(false);
  const change = (): void => setChanging(true);
  return (
    <div className="experiment-page">
      <ExperimentHead experiment={experiment} projects={projects} />
      <DraftControlBar experiment={experiment} onChange={change} />
      <Tabs tabs={[{ value: "set-up", label: "Set-up" }]} value="set-up" />
      <ExperimentSetupFacts
        experiment={experiment}
        project={projects?.find(({ id }) => id === experiment.projectId)}
        onChange={change}
      />
      {changing && <ChangeSetupWindow experiment={experiment} onClose={() => setChanging(false)} />}
    </div>
  );
}

function ExperimentHead({
  experiment,
  projects,
}: {
  readonly experiment: Experiment;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const [menuOpen, setMenuOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const showToast = useToast();
  const copyText = useCopyText();
  const navigate = useNavigate();
  const copying = useExperimentChange(copyExperiment);
  const copySetup = (): void =>
    copying.mutate(experiment.id, {
      onSuccess: ({ id }) => {
        showToast(COPIED_AS_A_DRAFT);
        void navigate({ to: "/work/experiments/$experimentId", params: { experimentId: id } });
      },
      onError: (error) => showToast(error.message),
    });
  const menu: MenuItem[] = [
    {
      icon: <Icon name="link" size={14} />,
      label: "Copy link",
      onSelect: () => {
        const url = new URL(`/work/experiments/${experiment.id}`, window.location.origin).href;
        copyText(url, {
          copied: "Link to the Experiment copied.",
          notCopied: `The link couldn't be copied: ${url}`,
        });
      },
    },
    {
      icon: <Icon name="copy" size={14} />,
      label: "Copy the set-up",
      disabled: copying.isPending,
      onSelect: copySetup,
    },
    {
      icon: <Icon name="trash-2" size={14} />,
      label: "Remove…",
      danger: true,
      onSelect: () => setRemoving(true),
    },
  ];
  return (
    <header className="experiment-head">
      <div className="experiment-head-grow">
        <div className="experiment-head-title">
          <h2>{experiment.title}</h2>
          <Badge tone="neutral">{STATE_NAMES[experiment.state]}</Badge>
        </div>
        {experiment.goal !== "" && <p className="experiment-goal">{experiment.goal}</p>}
        <div className="experiment-meta">
          <ProjectChip projectId={experiment.projectId} projects={projects} />
          <span>{setUpByWords(experiment, dayOf(experiment.createdAt))}</span>
        </div>
      </div>
      <Menu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        align="end"
        width={200}
        trigger={
          <IconButton
            size="sm"
            variant="secondary"
            icon={<Icon name="ellipsis" size={14} />}
            label={`More for ${experiment.title}`}
          />
        }
        items={menu}
      />
      {removing && (
        <RemoveExperimentDialog experiment={experiment} onClose={() => setRemoving(false)} />
      )}
    </header>
  );
}

/** Never started, with what it still needs before it can start. */
function DraftControlBar({
  experiment: { cannotStart },
  onChange,
}: {
  readonly experiment: Experiment;
  readonly onChange: () => void;
}): ReactNode {
  return (
    <section className="control-bar experiment-control-bar" aria-label="Controls">
      <div className="control-bar-main">
        <div className="control-bar-words">
          <Icon name="flask-conical" size={16} />
          <b>{NEVER_STARTED}</b>
        </div>
        <div className="control-bar-actions">
          <Button size="sm" variant="secondary" onClick={onChange}>
            Change the set-up
          </Button>
        </div>
      </div>
      {cannotStart.length > 0 && (
        <div className="experiment-needs">
          <span id="experiment-needs">Before it can start:</span>
          <ul aria-labelledby="experiment-needs">
            {cannotStart.map(({ field, reason }) => (
              <li key={`${field} ${reason}`}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function RemoveExperimentDialog({
  experiment: { id, title },
  onClose,
}: {
  readonly experiment: Experiment;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const showToast = useToast();
  const removing = useMutation({
    mutationFn: () => removeExperiment(id),
    // The page is left before anything is read again, or it would show the Experiment as missing.
    onSuccess: async () => {
      showToast(`${title} removed.`);
      await navigate({ to: "/work/experiments" });
      await queryClient.invalidateQueries({ queryKey: experimentQueries.list().queryKey });
    },
  });
  return (
    <Dialog
      size="small"
      title={`Remove ${title}?`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={removing.isPending} onClick={() => removing.mutate()}>
          Remove the Experiment
        </Button>
      }
    >
      <div className="dialog-stack">
        {removing.error && (
          <RefusalAlert title="The Experiment can't be removed" error={removing.error} />
        )}
        <p className="dialog-text">
          Its set-up goes with it, its final check included, and can&apos;t be brought back.
        </p>
      </div>
    </Dialog>
  );
}

function MissingExperiment({ error }: { readonly error: Error }): ReactNode {
  const gone = error instanceof ApiError && error.status === 404;
  return (
    <div className="experiment-page">
      {gone ? (
        <EmptyState
          icon="file-x"
          title={error.message}
          action={<Link to="/work/experiments">Back to Experiments</Link>}
        />
      ) : (
        <Alert tone="danger" title={error.message} />
      )}
    </div>
  );
}
