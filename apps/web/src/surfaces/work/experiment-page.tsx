import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type {
  Experiment,
  ExperimentFinalCheckAnswer,
  ExperimentTry,
  Project,
} from "@the-office/contracts";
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
  type TabItem,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ApiError } from "../../api/api-client.ts";
import { experimentQueries, removeExperiment } from "../../api/experiments.ts";
import { projectQueries } from "../../api/projects.ts";
import { TASKS } from "../../api/work.ts";
import { useCopyText } from "../../shell/copy-text.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { dayOf } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { isGoingOn } from "../../shell/work/work-section-counts.ts";
import { ExperimentBudgetCard } from "./experiment-budget-card.tsx";
import { ExperimentControlBar } from "./experiment-control-bar.tsx";
import { ExperimentFinalCheckCard } from "./experiment-final-check-card.tsx";
import { firstOpenTry, winningTry } from "./experiment-ranking.ts";
import { ExperimentScoreCard } from "./experiment-score-card.tsx";
import { ExperimentSetupFacts } from "./experiment-setup-facts.tsx";
import { ChangeSetupWindow } from "./experiment-setup-window.tsx";
import { CouldNotStartAlert, ExperimentStartCard } from "./experiment-start-card.tsx";
import { ExperimentThreadTab } from "./experiment-thread-tab.tsx";
import { ExperimentTriesTab, useOpenTry } from "./experiment-tries-tab.tsx";
import { triedExperiment } from "./experiment-try-words.ts";
import {
  RESULT_NAMES,
  RESULT_TONES,
  setUpByWords,
  STATE_NAMES,
  STATE_TONES,
} from "./experiment-words.ts";
import { useCopySetup } from "./use-copy-setup.ts";
import "./work.css";
import "./experiments.css";
import "./experiment-tries.css";

/**
 * An Experiment's page (spec screens/experiments.md, "An Experiment's page"), whatever the Project
 * filter: its head, its control bar, its scores and budget, its start and its tabs. The address of
 * an open try is the same page.
 */
export function ExperimentPage(): ReactNode {
  const { experimentId = "", tryNumber } = useParams({ strict: false });
  const experiment = useQuery(experimentQueries.one(experimentId));
  const hasTries = experiment.data !== undefined && triedExperiment(experiment.data) !== undefined;
  // Read before there is any, so the page stays as it is while the first try begins.
  const tries = useQuery(experimentQueries.tries(experimentId));
  const hasFinalCheck = experiment.data?.hasFinalCheck ?? false;
  const finalCheck = useQuery({
    ...experimentQueries.finalCheck(experimentId),
    enabled: hasFinalCheck,
  });
  const projects = useQuery(projectQueries.list()).data;
  usePageHeading({
    title: experiment.data?.title ?? "Work",
    parent: { label: "Experiments", to: "/work/experiments" },
    crumb: experiment.data?.title,
  });
  if (experiment.error) return <MissingExperiment error={experiment.error} />;
  if (hasTries && tries.error) return <MissingExperiment error={tries.error} />;
  const isRead =
    (!hasTries || tries.data !== undefined) && (!hasFinalCheck || !finalCheck.isPending);
  if (!experiment.data || !isRead) return <div className="experiment-page" />;
  return (
    <ExperimentShown
      key={experimentId}
      experiment={experiment.data}
      tries={tries.data?.tries ?? []}
      finalCheck={hasFinalCheck ? finalCheck.data : undefined}
      openedNumber={tryNumberOf(tryNumber)}
      projects={projects}
    />
  );
}

function tryNumberOf(param: string | undefined): number | undefined {
  return param !== undefined && /^[1-9]\d*$/.test(param) ? Number(param) : undefined;
}

type ExperimentTab = "tries" | "set-up" | "thread";

function ExperimentShown({
  experiment,
  tries,
  finalCheck,
  openedNumber,
  projects,
}: {
  readonly experiment: Experiment;
  readonly tries: readonly ExperimentTry[];
  /** Undefined with none, or when it can't be read, which the Set-up tab says. */
  readonly finalCheck: ExperimentFinalCheckAnswer | undefined;
  /** The try the address names. */
  readonly openedNumber: number | undefined;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const [changing, setChanging] = useState(false);
  const [chosenTab, setChosenTab] = useState<ExperimentTab>("tries");
  const openTry = useOpenTry(experiment.id);
  const change = (): void => setChanging(true);
  const project = projects?.find(({ id }) => id === experiment.projectId);
  const tried = triedExperiment(experiment);
  const openNumber = openedNumber ?? (tried && firstOpenTry(tried, tries, finalCheck));
  const showsFinalCheck =
    (tried?.progress.finished.length ?? 0) > 0 || finalCheck?.atStart?.state === "failed";
  const tab = tried ? chosenTab : "set-up";
  return (
    <div className="experiment-page">
      <ExperimentHead experiment={experiment} projects={projects} />
      <ExperimentControlBar
        experiment={experiment}
        finalCheck={finalCheck}
        winner={tried && winningTry(tried, tries, finalCheck)}
        project={project}
        onChange={change}
      />
      {experiment.state === "draft" && (
        <CouldNotStartAlert experiment={experiment} onChange={change} />
      )}
      {tried && tried.progress.finished.length > 0 && (
        <div className="experiment-cards">
          <ExperimentScoreCard
            tried={tried}
            openNumber={openNumber}
            onOpen={(number) => {
              setChosenTab("tries");
              openTry(number);
            }}
          />
          <ExperimentBudgetCard tried={tried} />
        </div>
      )}
      {finalCheck && showsFinalCheck && (
        <ExperimentFinalCheckCard
          experiment={experiment}
          tried={tried}
          finalCheck={finalCheck}
          project={project}
        />
      )}
      {experiment.start && (
        <ExperimentStartCard
          // Another start is another scoring, so no output of the last one stays open.
          key={experiment.start.startedAt}
          experimentId={experiment.id}
          start={experiment.start}
          finalRun={finalCheck?.atStart}
          project={project}
        />
      )}
      <Tabs
        tabs={tabsOf(tried?.progress.finished.length)}
        value={tab}
        onChange={(chosen) =>
          setChosenTab(chosen === "tries" || chosen === "thread" ? chosen : "set-up")
        }
      />
      {tried && tab === "tries" && (
        <ExperimentTriesTab
          tried={tried}
          tries={tries}
          finalCheck={finalCheck}
          openedNumber={openedNumber}
          openNumber={openNumber}
          project={project}
        />
      )}
      {tab === "set-up" && (
        <ExperimentSetupFacts experiment={experiment} project={project} onChange={change} />
      )}
      {tried && tab === "thread" && (
        <ExperimentThreadTab
          experimentId={experiment.id}
          personName={experiment.personName ?? "the Agent"}
        />
      )}
      {changing && <ChangeSetupWindow experiment={experiment} onClose={() => setChanging(false)} />}
    </div>
  );
}

/** Only Set-up before the first try. */
function tabsOf(finishedTries: number | undefined): TabItem[] {
  const setUp = { value: "set-up", label: "Set-up" };
  if (finishedTries === undefined) return [setUp];
  return [
    { value: "tries", label: "Tries", count: finishedTries },
    setUp,
    { value: "thread", label: "Thread" },
  ];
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
  const copyText = useCopyText();
  const { copySetup, isCopying } = useCopySetup(experiment.id);
  const result = experiment.progress?.end?.result;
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
      disabled: isCopying,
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
          <Badge tone={STATE_TONES[experiment.state]}>{STATE_NAMES[experiment.state]}</Badge>
          {result && <Badge tone={RESULT_TONES[result]}>{RESULT_NAMES[result]}</Badge>}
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

function RemoveExperimentDialog({
  experiment,
  onClose,
}: {
  readonly experiment: Experiment;
  readonly onClose: () => void;
}): ReactNode {
  const { id, title } = experiment;
  const hasTries = triedExperiment(experiment) !== undefined;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const showToast = useToast();
  const removing = useMutation({
    mutationFn: () => removeExperiment(id),
    // The page is left before anything is read again, or it would show the Experiment as missing.
    onSuccess: async () => {
      showToast(`${title} removed.`);
      await navigate({ to: "/work/experiments" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: experimentQueries.list().queryKey }),
        // The Tasks made from its tries no longer link to it.
        queryClient.invalidateQueries({ queryKey: TASKS }),
      ]);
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
          {isGoingOn(experiment) && "It is stopped first. "}
          Its set-up{hasTries && ", its tries, its Thread"} and its final check go with it, and
          can&apos;t be brought back.
          {hasTries && " A Task made from one of its tries stays, with its title and no link."}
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
