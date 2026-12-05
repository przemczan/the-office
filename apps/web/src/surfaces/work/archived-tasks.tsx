import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Project, TaskSummary } from "@the-office/contracts";
import { Alert, DataTable, Icon, type DataTableColumn } from "@the-office/ui";
import type { ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import {
  archivePeriodQuery,
  initiativeQueries,
  taskQueries,
  useEveryTask,
} from "../../api/work.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { dayOf } from "../../shell/time.ts";
import { dropReasonWords } from "../../shell/work/drop-reason-field.tsx";
import { KindMark, TaskStateBadge } from "../../shell/work/task-state-badge.tsx";
import { ArchiveFilterBar } from "./archive-filter-bar.tsx";
import { RestoreButton } from "./archive-parts.tsx";
import { archiveEmptyWords, monthLineWords } from "./archive-words.ts";
import { PageBar } from "./page-bar.tsx";
import { useArchiveAddress, useShowLastPageWhenPast } from "./use-archive-address.ts";

/**
 * Work › Archived › Tasks: the archived Tasks the Project filter shows, the one that ended last on
 * top under a line per month, 25 to a page, read a page at a time from the service; its search,
 * filter and page are kept in the address. Each is one click from the board again.
 */
export function ArchivedTasks(): ReactNode {
  const projectFilter = useProjectFilter();
  const projects = useQuery(projectQueries.list());
  const archivePeriod = useQuery(archivePeriodQuery()).data?.archivePeriod;
  // A Duplicate of names its Task, which may be on the board or archived.
  const everyTask = useEveryTask();
  const address = useArchiveAddress(undefined);
  const shown = useQuery({
    ...taskQueries.archivedPage({ ...address.asked, projects: projectFilter.filter }),
    placeholderData: keepPreviousData,
  });
  useShowLastPageWhenPast(address, shown.data);
  // Only to count those in other Projects, for the note above the table.
  const everywhere = useQuery({
    ...taskQueries.archivedPage({ ...address.asked, page: 1, projects: "all" }),
    enabled: projectFilter.filter !== "all",
    placeholderData: keepPreviousData,
  });

  if (shown.error) return <Alert tone="danger" title={shown.error.message} />;
  if (!shown.data) return null;
  const page = shown.data;
  const elsewhere =
    projectFilter.filter === "all" || !everywhere.data ? 0 : everywhere.data.total - page.total;
  return (
    <div className="archived-list">
      <ArchiveFilterBar
        words={{
          landmark: "Filter the archived Tasks",
          searchLabel: "Search archived Tasks",
          placeholder: "Search archived Tasks, Plans and Definitions of Done",
        }}
        address={address}
        counts={page.counts}
      />
      <InOtherProjectsNote count={elsewhere} one="archived Task" many="archived Tasks" />
      <div className="archived-table">
        <DataTable
          narrow="own-box"
          columns={columnsFor(projects.data, everyTask.data ?? page.tasks)}
          rows={[...page.tasks]}
          groupOf={(task) => monthLineWords(task.endedAt)}
          empty={archiveEmptyWords({
            noun: "Task",
            menu: "its More menu",
            counts: page.counts,
            query: address.filters.query,
            everyProject: projectFilter.filter === "all",
            archivePeriod,
          })}
        />
      </div>
      <PageBar
        page={address.asked.page}
        total={page.total}
        pageSize={page.pageSize}
        onPageChange={address.showPage}
      />
      <p className="archived-note">
        <Icon name="info" size={13} />
        <span>
          The one that ended last on top, by month. Restore puts a Task back on the board, in Done
          or Dropped, for another Archive period; its page and Threads stay readable while it is
          archived.
        </span>
      </p>
    </div>
  );
}

/** The name of the Initiative a Task belongs to, once the Initiatives are read. */
function TaskInitiative({ initiativeId }: { readonly initiativeId: string }): ReactNode {
  const initiatives = useQuery(initiativeQueries.list());
  const name = initiatives.data?.find(({ id }) => id === initiativeId)?.name;
  if (name === undefined) return null;
  return (
    <span className="archived-name-initiative">
      <Icon name="flag" size={12} />
      {name}
    </span>
  );
}

function columnsFor(
  projects: readonly Project[] | undefined,
  tasks: readonly TaskSummary[],
): DataTableColumn<TaskSummary>[] {
  return [
    {
      key: "task",
      header: "Task",
      wrap: true,
      render: (task) => (
        <span className="archived-name">
          <span className="archived-name-title">
            <KindMark kind={task.kind} />
            <Link to="/tasks/$taskId" params={{ taskId: task.id }}>
              {task.title}
            </Link>
          </span>
          <span className="archived-name-sub">
            <ProjectChip projectId={task.projectId} projects={projects} />
            {task.initiativeId !== null && <TaskInitiative initiativeId={task.initiativeId} />}
          </span>
        </span>
      ),
    },
    {
      key: "state",
      header: "State",
      // The Drop reason sits under the badge, so no column stays empty for Done Tasks.
      render: (task) => (
        <span className="archived-task-state">
          <TaskStateBadge state={task.state} size="sm" />
          {task.state === "dropped" && task.dropReason !== null && (
            <span className="archived-drop-reason">
              {dropReasonWords(
                task.dropReason,
                tasks.find(
                  ({ id }) =>
                    task.dropReason?.kind === "duplicate" && id === task.dropReason.taskId,
                ),
              )}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "endedAt",
      header: "Ended",
      muted: true,
      render: (task) => (task.endedAt === null ? "—" : dayOf(task.endedAt)),
    },
    {
      key: "restore",
      header: "",
      align: "right",
      render: (task) => <RestoreButton task={task} size="sm" />,
    },
  ];
}
