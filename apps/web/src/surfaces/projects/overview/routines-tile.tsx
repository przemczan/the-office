import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Project, Routine } from "@the-office/contracts";
import { Badge } from "@the-office/ui";
import type { ReactNode } from "react";
import { routineQueries } from "../../../api/routines.ts";
import { RoutineStandingBadge } from "../routines/routine-parts.tsx";
import {
  moreUnderRoutinesWords,
  nextDueFirst,
  nextDueLine,
  NO_ROUTINES_TILE,
} from "../routines/routine-words.ts";
import { OverviewTile, TileEmpty } from "./overview-tile.tsx";

/** How many of the Project's Routines the tile names. */
const SHOWN_ROUTINES = 5;

/**
 * The Routines tile (screens/project-page.md, "Routines tile"): up to 5 of the Project's Routines,
 * the next due first.
 */
export function RoutinesTile({ project }: { readonly project: Project }): ReactNode {
  const read = useQuery(routineQueries.ofProject(project.id));
  const toRoutines = (children: string, className?: string): ReactNode => (
    <Link
      to="/projects/$projectId/routines"
      params={{ projectId: project.id }}
      className={className}
    >
      {children}
    </Link>
  );
  return (
    <OverviewTile
      icon="calendar-clock"
      title="Routines"
      link={toRoutines("All Routines", "project-block-link")}
      readings={[read]}
    >
      {() => {
        const all = nextDueFirst(read.data?.routines ?? []);
        if (all.length === 0) {
          return (
            <TileEmpty>
              {NO_ROUTINES_TILE} {toRoutines("Add one under Routines")}
            </TileEmpty>
          );
        }
        const more = all.length - SHOWN_ROUTINES;
        return (
          <>
            <ul className="project-overview-list" aria-label={`${project.name}'s Routines`}>
              {all.slice(0, SHOWN_ROUTINES).map((routine) => (
                <RoutineRow key={routine.id} routine={routine} />
              ))}
            </ul>
            {more > 0 && (
              <p className="project-overview-empty">{toRoutines(moreUnderRoutinesWords(more))}</p>
            )}
          </>
        );
      }}
    </OverviewTile>
  );
}

function RoutineRow({ routine }: { readonly routine: Routine }): ReactNode {
  const cannotRun = routine.cannotRun.length > 0;
  return (
    <li>
      <span className="project-overview-row">
        <Link
          to="/projects/$projectId/routines/$routineId"
          params={{ projectId: routine.projectId, routineId: routine.id }}
          className="project-overview-name"
        >
          {routine.title}
        </Link>
        <Badge size="sm">Not run yet</Badge>
        {cannotRun && <RoutineStandingBadge routine={routine} />}
      </span>
      <span className="project-overview-empty">
        {cannotRun ? routine.cannotRun.map(({ reason }) => reason).join(" ") : nextDueLine(routine)}
      </span>
    </li>
  );
}
