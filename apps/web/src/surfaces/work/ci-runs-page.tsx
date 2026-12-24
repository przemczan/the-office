import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { CiRun, CiRunFailure, CiRunJobs, CiRunListing, Project } from "@the-office/contracts";
import {
  Alert,
  Badge,
  Button,
  DataTable,
  Icon,
  IconButton,
  Popover,
  type DataTableColumn,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ciRunQueries, refreshCiRuns, rerunCiRun } from "../../api/ci-runs.ts";
import { projectQueries } from "../../api/projects.ts";
import { BlockLoader } from "../../shell/block-loader.tsx";
import { CI_RUN_STATUS_WORDS } from "../../shell/ci-run-status-words.ts";
import { ciRunName, ciRunProblemWords, shortCommit } from "../../shell/code-host-words.ts";
import { FloatingMenu } from "../../shell/floating-menu.tsx";
import { GitHubPermissionsPrompt } from "../../shell/github-permissions-prompt.tsx";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { narrowed } from "../../shell/project-filter/project-filter-choices.ts";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { pageCountOf, pageOf } from "./archive-words.ts";
import {
  canRerun,
  CI_FAILURE_OUTCOME_WORDS,
  IN_OTHER_PROJECTS,
  NO_CI_RUNS,
  NOT_THE_CODES,
  OUT_OF_DATE,
  OUT_OF_DATE_TITLE,
  problemTitle,
  REFRESH_HINT,
  RERUN_ALL,
  RERUN_FAILED,
  START_A_WORKFLOW,
  startedWords,
  WHAT_TO_DO,
} from "./ci-run-words.ts";
import { PageBar } from "./page-bar.tsx";
import { StartWorkflowDialog } from "./start-workflow-dialog.tsx";

/** How many runs a page of CI runs holds, read from the runs the service keeps (at most 30 a Project). */
const CI_RUNS_PAGE_SIZE = 25;

/**
 * Work › CI runs: each Project's recent CI runs, in the Projects the Project filter shows, as the
 * service last read them from the code host; Refresh asks for a read now, and `ci-runs.changed`
 * brings what it found. A failed or cancelled run can run again, and Start a workflow starts one by
 * hand.
 */
export function CiRunsPage(): ReactNode {
  const list = useQuery(ciRunQueries.list());
  const projects = useQuery(projectQueries.list());
  const projectFilter = useProjectFilter();
  const refreshing = useMutation({ mutationFn: refreshCiRuns });
  const [starting, setStarting] = useState(false);
  const { shown, elsewhere } = narrowed(list.data?.runs ?? [], (run) =>
    projectFilter.shows([run.projectId]),
  );
  const listings = (list.data?.projects ?? []).filter((listing) =>
    projectFilter.shows([listing.projectId]),
  );
  const startable = (projects.data ?? []).filter((project) =>
    listings.some((listing) => listing.projectId === project.id),
  );
  const navigate = useNavigate();
  const page = pageOf(useSearch({ from: "/work/ci" })) ?? 1;
  // A page past the last, after the Project filter narrows the runs, stands for the last.
  const shownPage = Math.min(page, pageCountOf(shown.length, CI_RUNS_PAGE_SIZE));
  const { filter } = projectFilter;
  const staleProjects = new Set(
    listings.filter((listing) => listing.stale).map((listing) => listing.projectId),
  );
  return (
    <div className="pull-requests-page">
      <GitHubPermissionsPrompt />
      <div className="pull-requests-head">
        <span className="pull-requests-hint">{REFRESH_HINT}</span>
        <span className="ci-runs-head-actions">
          <Button
            variant="secondary"
            size="sm"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            loading={refreshing.isPending}
            onClick={() => refreshing.mutate()}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            iconLeft={<Icon name="play" size={14} />}
            onClick={() => setStarting(true)}
          >
            {START_A_WORKFLOW}
          </Button>
        </span>
      </div>
      {starting && (
        <StartWorkflowDialog
          projects={startable}
          presetProjectId={filter !== "all" && filter.length === 1 ? filter[0] : undefined}
          onClose={() => setStarting(false)}
        />
      )}
      {refreshing.error && (
        <RefusalAlert title="The CI runs weren't refreshed" error={refreshing.error} />
      )}
      {listings.map((listing) => (
        <ProblemAlert key={listing.projectId} listing={listing} projects={projects.data} />
      ))}
      {list.error && <Alert tone="danger" title={list.error.message} />}
      {!list.data && !list.error && <BlockLoader shape="rows" label="Loading CI runs…" />}
      {list.data && (
        <>
          <InOtherProjectsNote count={elsewhere} {...IN_OTHER_PROJECTS} />
          <DataTable
            narrow="own-box"
            columns={columnsFor(projects.data, staleProjects)}
            rows={shown.slice((shownPage - 1) * CI_RUNS_PAGE_SIZE, shownPage * CI_RUNS_PAGE_SIZE)}
            empty={NO_CI_RUNS}
          />
          <PageBar
            page={page}
            total={shown.length}
            pageSize={CI_RUNS_PAGE_SIZE}
            onPageChange={(next) =>
              void navigate({
                to: "/work/ci",
                search: next > 1 ? { page: next } : {},
                replace: true,
              })
            }
          />
        </>
      )}
    </div>
  );
}

function ProblemAlert({
  listing,
  projects,
}: {
  readonly listing: CiRunListing;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  if (listing.problem === null) return null;
  const name = projects?.find((project) => project.id === listing.projectId)?.name;
  return (
    <Alert tone="warning" title={problemTitle(name ?? listing.projectId)}>
      {ciRunProblemWords(listing.problem)}
    </Alert>
  );
}

function columnsFor(
  projects: readonly Project[] | undefined,
  staleProjects: ReadonlySet<string>,
): DataTableColumn<CiRun>[] {
  return [
    {
      key: "status",
      header: "Status",
      render: (run) => {
        const words = CI_RUN_STATUS_WORDS[run.status];
        return (
          <span className="ci-runs-stale">
            <span title={words.title}>
              <Badge tone={words.tone} dot size="sm">
                {words.label}
              </Badge>
            </span>
            {staleProjects.has(run.projectId) && (
              <span title={OUT_OF_DATE_TITLE}>
                <Badge tone="warning" size="sm">
                  {OUT_OF_DATE}
                </Badge>
              </span>
            )}
          </span>
        );
      },
    },
    { key: "workflow", header: "Workflow", wrap: true, render: (run) => run.workflow },
    {
      key: "run",
      header: "Run",
      wrap: true,
      render: (run) => (
        <span className="ci-run-name">
          <a className="ci-run-link" href={run.url} target="_blank" rel="noopener noreferrer">
            #{run.number} · {run.title}
            <Icon name="external-link" size={12} />
          </a>
          {run.attempt > 1 && <span className="ci-run-attempt">attempt {run.attempt}</span>}
          {run.failure !== null && <FailureOutcome failure={run.failure} />}
        </span>
      ),
    },
    {
      key: "project",
      header: "Project",
      render: (run) => <ProjectChip projectId={run.projectId} projects={projects} />,
    },
    {
      key: "branch",
      header: "Branch",
      mono: true,
      wrap: true,
      render: (run) => (
        <span className="ci-run-branch">
          <span>{run.branch ?? "—"}</span>
          {run.taskId !== null && (
            <Link to="/tasks/$taskId" params={{ taskId: run.taskId }}>
              Task
            </Link>
          )}
        </span>
      ),
    },
    {
      key: "commit",
      header: "Commit",
      mono: true,
      render: (run) => shortCommit(run.commit),
    },
    { key: "trigger", header: "Trigger", render: (run) => run.trigger },
    {
      key: "started",
      header: "Started",
      muted: true,
      render: (run) => startedWords(run.startedAt),
    },
    {
      key: "actions",
      header: "",
      render: (run) => (canRerun(run) ? <RerunCell run={run} /> : null),
    },
  ];
}

/**
 * What came of a failed run that counts: linked to its Task once that is made (while claimed, its
 * id is known but no Task has it), and why it isn't the code's when the Planner said so.
 */
function FailureOutcome({ failure }: { readonly failure: CiRunFailure }): ReactNode {
  const { outcome, taskId, notTheCodes } = failure;
  const words = CI_FAILURE_OUTCOME_WORDS[outcome];
  const linked = taskId !== null && (outcome === "opened" || outcome === "joined");
  return (
    <span className="ci-run-outcome">
      {linked ? (
        <Link to="/tasks/$taskId" params={{ taskId }}>
          {words}
        </Link>
      ) : (
        words
      )}
      {notTheCodes !== null && (
        <Popover
          label={NOT_THE_CODES}
          triggerClassName="plain-mark ci-run-not-the-codes"
          trigger={
            <Badge tone="warning" size="sm">
              {NOT_THE_CODES}
            </Badge>
          }
        >
          <div className="ci-run-not-the-codes-words">
            <p className="popover-words">{notTheCodes.reason}</p>
            <p className="popover-words">
              <strong>{WHAT_TO_DO}:</strong> {notTheCodes.toDo}
            </p>
          </div>
        </Popover>
      )}
    </span>
  );
}

/** The re-run menu of one failed or cancelled run, with its own pending state and refusal. */
function RerunCell({ run }: { readonly run: CiRun }): ReactNode {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const rerunning = useMutation({
    mutationFn: (jobs: CiRunJobs) => rerunCiRun(run.projectId, run.id, jobs),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ci-runs"] }),
  });
  return (
    <div className="ci-run-actions">
      <FloatingMenu
        open={open}
        onOpenChange={setOpen}
        align="end"
        width={200}
        trigger={
          <IconButton
            size="xs"
            icon={<Icon name={rerunning.isPending ? "loader" : "ellipsis"} size={14} />}
            label={`More for ${ciRunName(run)}`}
            disabled={rerunning.isPending}
          />
        }
        items={[
          {
            icon: <Icon name="rotate-ccw" size={14} />,
            label: RERUN_ALL,
            onSelect: () => rerunning.mutate("all"),
          },
          {
            icon: <Icon name="rotate-ccw" size={14} />,
            label: RERUN_FAILED,
            onSelect: () => rerunning.mutate("failed"),
          },
        ]}
      />
      {rerunning.isPending && <span className="ci-run-attempt">Re-running…</span>}
      {rerunning.error && (
        <span className="ci-run-refusal" role="alert">
          {rerunning.error.message}
        </span>
      )}
    </div>
  );
}
