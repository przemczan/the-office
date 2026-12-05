import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ArchivedInitiative, Project } from "@the-office/contracts";
import { Alert, Badge, DataTable, Icon, type DataTableColumn } from "@the-office/ui";
import type { ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { archivePeriodQuery, initiativeQueries } from "../../api/work.ts";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { dayOf } from "../../shell/time.ts";
import { ArchiveFilterBar } from "./archive-filter-bar.tsx";
import { RestoreInitiativeButton } from "./archive-parts.tsx";
import { archiveEmptyWords, monthLineWords } from "./archive-words.ts";
import { finalCountWords } from "./initiative-columns.ts";
import { InitiativeProjects } from "./initiative-parts.tsx";
import { INITIATIVE_STATE_TONES, initiativeStateName } from "./initiative-words.ts";
import { PageBar } from "./page-bar.tsx";
import { useArchiveAddress, useShowLastPageWhenPast } from "./use-archive-address.ts";

/**
 * Work › Archived › Initiatives: the archived Initiatives the Project filter shows, the one that
 * ended last on top under a line per month, 25 to a page, read a page at a time from the service;
 * its search, filter and page are kept in the address.
 */
export function ArchivedInitiatives(): ReactNode {
  const projectFilter = useProjectFilter();
  const projects = useQuery(projectQueries.list());
  const archivePeriod = useQuery(archivePeriodQuery()).data?.archivePeriod;
  const address = useArchiveAddress("initiatives");
  const shown = useQuery({
    ...initiativeQueries.archived({ ...address.asked, projects: projectFilter.filter }),
    placeholderData: keepPreviousData,
  });
  useShowLastPageWhenPast(address, shown.data);
  // Only to count those in other Projects, for the note above the table.
  const everywhere = useQuery({
    ...initiativeQueries.archived({ ...address.asked, page: 1, projects: "all" }),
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
          landmark: "Filter the archived Initiatives",
          searchLabel: "Search archived Initiatives",
          placeholder: "Search archived Initiatives and their outcomes",
        }}
        address={address}
        counts={page.counts}
      />
      <InOtherProjectsNote
        count={elsewhere}
        one="archived Initiative"
        many="archived Initiatives"
      />
      <div className="archived-table">
        <DataTable
          narrow="own-box"
          columns={columnsFor(projects.data)}
          rows={[...page.initiatives]}
          groupOf={(initiative) => monthLineWords(initiative.endedAt)}
          empty={archiveEmptyWords({
            noun: "Initiative",
            menu: "its card's More menu",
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
          The one that ended last on top, by month. Restore puts an Initiative back on the board, in
          Done or Dropped, for another Archive period; its page and Threads stay readable while it
          is archived.
        </span>
      </p>
    </div>
  );
}

function columnsFor(
  projects: readonly Project[] | undefined,
): DataTableColumn<ArchivedInitiative>[] {
  return [
    {
      key: "initiative",
      header: "Initiative",
      wrap: true,
      render: (initiative) => (
        <span className="archived-name">
          <span className="archived-name-title">
            <Link to="/work/initiatives/$initiativeId" params={{ initiativeId: initiative.id }}>
              {initiative.name}
            </Link>
          </span>
          <span className="archived-name-sub">
            <InitiativeProjects initiative={initiative} projects={projects} />
            <span>
              {finalCountWords({ done: initiative.tasksDone, counted: initiative.tasksCounted })}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: "state",
      header: "State",
      render: (initiative) => (
        <Badge tone={INITIATIVE_STATE_TONES[initiative.state]} size="sm" dot>
          {initiativeStateName(initiative.state, undefined)}
        </Badge>
      ),
    },
    {
      key: "endedAt",
      header: "Ended",
      muted: true,
      render: (initiative) => (initiative.endedAt === null ? "—" : dayOf(initiative.endedAt)),
    },
    {
      key: "restore",
      header: "",
      align: "right",
      render: (initiative) => <RestoreInitiativeButton initiative={initiative} size="sm" />,
    },
  ];
}
