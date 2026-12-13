import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { Project, RoadmapSummary } from "@the-office/contracts";
import { Alert, Button, FoldButton, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { createRoadmap, roadmapQueries } from "../../api/roadmaps.ts";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { dayOf } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { useArchivedRoadmapsFold } from "./archived-roadmaps-fold.ts";
import { RoadmapProgressLine, RoadmapWindow, useRoadmapAnswer } from "./roadmap-parts.tsx";
import {
  createdToast,
  firstProjectsFor,
  NO_ROADMAP_IN_PROJECTS_SHOWN,
  NO_ROADMAPS_YET,
  roadmapCountsWords,
  ROADMAPS_HEAD_LINE,
  type RoadmapDraft,
} from "./roadmap-words.ts";

/**
 * Work › Roadmaps (spec screens/roadmaps.md): a row per Roadmap not archived in the Projects shown,
 * the one made last on top, New Roadmap, and the Archived fold at the foot. Nothing is drawn until
 * the Roadmaps are read.
 */
export function RoadmapsPage(): ReactNode {
  const list = useQuery(roadmapQueries.list());
  const projects = useQuery(projectQueries.list()).data;
  const projectFilter = useProjectFilter();
  const [making, setMaking] = useState(false);
  if (list.error) {
    return (
      <div className="roadmaps-page">
        <Alert tone="danger" title={list.error.message} />
      </div>
    );
  }
  if (!list.data) return <div className="roadmaps-page" />;
  const roadmaps = list.data.roadmaps;
  const shown = (roadmap: RoadmapSummary): boolean => projectFilter.shows(roadmap.projectIds);
  const open = roadmaps.filter(({ archivedAt }) => archivedAt === null);
  const archived = roadmaps.filter(({ archivedAt }) => archivedAt !== null);
  const openShown = open.filter(shown);
  const archivedShown = archived.filter(shown);
  const elsewhere = roadmaps.length - openShown.length - archivedShown.length;
  return (
    <div className="roadmaps-page">
      <div className="roadmaps-head">
        <span className="roadmaps-head-line">{ROADMAPS_HEAD_LINE}</span>
        <Button size="sm" iconLeft={<Icon name="plus" size={14} />} onClick={() => setMaking(true)}>
          New Roadmap
        </Button>
      </div>
      {roadmaps.length === 0 ? (
        <p className="roadmaps-empty">{NO_ROADMAPS_YET}</p>
      ) : (
        openShown.length === 0 &&
        archivedShown.length === 0 && (
          <p className="roadmaps-empty">{NO_ROADMAP_IN_PROJECTS_SHOWN}</p>
        )
      )}
      {openShown.length > 0 && (
        <ul className="roadmaps-list" aria-label="Roadmaps">
          {openShown.map((roadmap) => (
            <li key={roadmap.id}>
              <RoadmapRow roadmap={roadmap} projects={projects} />
            </li>
          ))}
        </ul>
      )}
      <InOtherProjectsNote count={elsewhere} one="Roadmap" many="Roadmaps" />
      <ArchivedRoadmaps roadmaps={archivedShown} projects={projects} />
      {making && <NewRoadmapWindow onClose={() => setMaking(false)} />}
    </div>
  );
}

function RoadmapRow({
  roadmap,
  projects,
}: {
  readonly roadmap: RoadmapSummary;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const counts = roadmapCountsWords(roadmap);
  return (
    <article className="roadmap-row" aria-label={roadmap.name}>
      <div className="roadmap-row-main">
        <Link
          to="/work/roadmaps/$roadmapId"
          params={{ roadmapId: roadmap.id }}
          className="roadmap-row-name"
        >
          <Icon name="route" size={14} />
          {roadmap.name}
        </Link>
        <span className="roadmap-row-goal">{roadmap.goal}</span>
        <span className="roadmap-row-projects">
          {roadmap.projectIds.map((projectId) => (
            <ProjectChip key={projectId} projectId={projectId} projects={projects} />
          ))}
        </span>
      </div>
      <div className="roadmap-row-progress">
        <RoadmapProgressLine progress={roadmap.progress} itemCount={roadmap.items.length} />
        {counts && <span className="roadmap-row-counts">{counts}</span>}
      </div>
    </article>
  );
}

/**
 * The Archived fold at the list's foot: folded at first and as this browser last left it, a row per
 * archived Roadmap when unfolded; left out with none archived.
 */
function ArchivedRoadmaps({
  roadmaps,
  projects,
}: {
  readonly roadmaps: readonly RoadmapSummary[];
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const fold = useArchivedRoadmapsFold();
  if (roadmaps.length === 0) return null;
  return (
    <div className="roadmaps-archived">
      <FoldButton unfolded={fold.open} className="roadmaps-archived-line" onClick={fold.toggle}>
        <Icon name="archive" size={14} />
        Archived <span className="board-count">{roadmaps.length.toLocaleString("en-US")}</span>
      </FoldButton>
      {fold.open && (
        <ul className="roadmaps-list" aria-label="Archived Roadmaps">
          {roadmaps.map((roadmap) => (
            <li key={roadmap.id}>
              <article className="roadmap-row archived" aria-label={roadmap.name}>
                <div className="roadmap-row-main">
                  <Link
                    to="/work/roadmaps/$roadmapId"
                    params={{ roadmapId: roadmap.id }}
                    className="roadmap-row-name"
                  >
                    <Icon name="route" size={14} />
                    {roadmap.name}
                  </Link>
                  <span className="roadmap-row-projects">
                    {roadmap.projectIds.map((projectId) => (
                      <ProjectChip key={projectId} projectId={projectId} projects={projects} />
                    ))}
                  </span>
                </div>
                <div className="roadmap-row-progress">
                  <RoadmapProgressLine
                    progress={roadmap.progress}
                    itemCount={roadmap.items.length}
                  />
                  {roadmap.archivedAt !== null && (
                    <span className="roadmap-row-counts">archived {dayOf(roadmap.archivedAt)}</span>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** New Roadmap: the Projects the Project filter shows chosen first; its page opens once made. */
function NewRoadmapWindow({ onClose }: { readonly onClose: () => void }): ReactNode {
  const { filter } = useProjectFilter();
  const projects = useQuery(projectQueries.list()).data;
  const navigate = useNavigate();
  const showToast = useToast();
  const answered = useRoadmapAnswer();
  const creating = useMutation({
    mutationFn: ({ name, goal, projectIds }: RoadmapDraft) =>
      createRoadmap({ name, goal, projectIds: [...projectIds] }),
    onSuccess: async (roadmap) => {
      showToast(createdToast(roadmap.name));
      onClose();
      await answered(roadmap);
      await navigate({ to: "/work/roadmaps/$roadmapId", params: { roadmapId: roadmap.id } });
    },
  });
  // The window waits for the Projects, so the filter's are chosen when it opens.
  if (projects === undefined) return null;
  return (
    <RoadmapWindow
      title="New Roadmap"
      button="Create"
      refusedTitle="The Roadmap can't be created"
      start={{
        name: "",
        goal: "",
        projectIds: firstProjectsFor(
          filter,
          projects.map(({ id }) => id),
        ),
      }}
      saving={creating}
      onSave={(draft) => creating.mutate(draft)}
      onClose={onClose}
    />
  );
}
