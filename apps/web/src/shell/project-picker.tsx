// The one Project picker of the work windows: docs/spec/screens/shell.md#project-picker.
import { useQuery } from "@tanstack/react-query";
import type { Project, ProjectFilter, TaskSummary } from "@the-office/contracts";
import { Field, Icon, RadioList, SearchableSelect } from "@the-office/ui";
import { useId, type ReactNode } from "react";
import { taskQueries } from "../api/work.ts";
import { useProjectFilter } from "./project-filter/use-project-filter.ts";
import { ProjectMark } from "./project-mark.tsx";
import { NO_PROJECT_MATCHES } from "./work/publish-a-branch-words.ts";
import "./project-picker.css";

/** Up to this many Projects offered, each is a tile; past it, the quick picks and the search. */
export const PROJECTS_SHOWN_AS_TILES = 10;

/** How many tiles the picker shows at most past `PROJECTS_SHOWN_AS_TILES`, Office-wide included. */
export const QUICK_PICKS = 6;

/** A Project's id, or null for Office-wide, which only an Idea can be. */
export type ProjectChoice = string | null;

/** What the picker offers, worked out once by `useProjectPicks` for the window and its picker. */
export interface ProjectPicks {
  readonly offered: readonly Project[];
  /** Whether Office-wide is offered, first, as an Idea's. */
  readonly officeWide: boolean;
  /** The tiles, in order: every choice when there are few, else the quick picks. */
  readonly tiles: readonly ProjectChoice[];
  /** Whether the other Projects are found in "Find a Project". */
  readonly searchable: boolean;
  /** What is chosen until the user chooses; undefined while it can't be told yet, or for none. */
  readonly firstChoice: ProjectChoice | undefined;
}

/**
 * The quick picks' Projects, each once and in this order: the one the window starts in, those the
 * Project filter shows while it is narrowed, then those of the Tasks added last; only Projects
 * offered, and one fewer when Office-wide takes the first tile.
 */
export function quickPicksFor({
  offered,
  startingProjectId,
  filter,
  tasks,
  officeWide,
}: {
  readonly offered: readonly Project[];
  readonly startingProjectId: string | null | undefined;
  readonly filter: ProjectFilter;
  /** Undefined while the Task list loads. */
  readonly tasks: readonly TaskSummary[] | undefined;
  readonly officeWide: boolean;
}): string[] {
  const offeredIds = new Set(offered.map(({ id }) => id));
  const picks = new Set<string>();
  const add = (projectId: string | null | undefined): void => {
    if (projectId !== null && projectId !== undefined && offeredIds.has(projectId)) {
      picks.add(projectId);
    }
  };
  add(startingProjectId);
  if (filter !== "all") filter.forEach(add);
  (tasks ?? [])
    .toSorted((first, second) => second.createdAt.localeCompare(first.createdAt))
    .forEach((task) => add(task.projectId));
  return [...picks].slice(0, officeWide ? QUICK_PICKS - 1 : QUICK_PICKS);
}

/**
 * What is chosen until the user chooses: Office-wide for an Idea, else the Project the window
 * starts in when it is offered, else the first tile; with no tile, the first Project offered once
 * the quick picks are all known (`settled`), so the choice never jumps as the Task list loads.
 */
export function firstChoiceFor({
  offered,
  startingProjectId,
  tiles,
  officeWide,
  settled,
}: {
  readonly offered: readonly Project[];
  readonly startingProjectId: string | null | undefined;
  readonly tiles: readonly ProjectChoice[];
  readonly officeWide: boolean;
  readonly settled: boolean;
}): ProjectChoice | undefined {
  if (officeWide) return startingProjectId ?? null;
  if (offered.some(({ id }) => id === startingProjectId)) return startingProjectId;
  const firstTile = tiles[0];
  if (firstTile !== undefined) return firstTile;
  return settled ? offered[0]?.id : undefined;
}

/** The picks of a window offering `offered`, which it starts in `startingProjectId`. */
export function useProjectPicks({
  offered,
  startingProjectId,
  officeWide = false,
}: {
  /** Undefined while the Projects load. */
  readonly offered: readonly Project[] | undefined;
  readonly startingProjectId?: string | null;
  readonly officeWide?: boolean;
}): ProjectPicks {
  const projects = offered ?? [];
  const searchable = projects.length > PROJECTS_SHOWN_AS_TILES;
  const { filter } = useProjectFilter();
  const tasks = useQuery({ ...taskQueries.list(), enabled: searchable });
  const projectTiles = searchable
    ? quickPicksFor({ offered: projects, startingProjectId, filter, tasks: tasks.data, officeWide })
    : projects.map(({ id }) => id);
  const tiles: readonly ProjectChoice[] = officeWide ? [null, ...projectTiles] : projectTiles;
  return {
    offered: projects,
    officeWide,
    tiles,
    searchable,
    firstChoice:
      offered === undefined
        ? undefined
        : firstChoiceFor({
            offered: projects,
            startingProjectId,
            tiles,
            officeWide,
            settled: !searchable || tasks.data !== undefined || tasks.isError,
          }),
  };
}

/** A tile's radio value; Office-wide's is none a Project's id can be. */
const OFFICE_WIDE_TILE = ":office-wide:";

function tileValueOf(choice: ProjectChoice): string {
  return choice ?? OFFICE_WIDE_TILE;
}

/** A tile's mark and name, the name cut short with an ellipsis when the tile is too narrow. */
function TileLabel({
  choice,
  offered,
}: {
  readonly choice: ProjectChoice;
  readonly offered: readonly Project[];
}): ReactNode {
  const project = offered.find(({ id }) => id === choice);
  return (
    <span className="project-picker-tile">
      {choice === null ? (
        <Icon name="building-2" size={12} />
      ) : (
        project && <ProjectMark project={project} />
      )}
      <span className="project-picker-name">
        {choice === null ? "Office-wide" : (project?.name ?? choice)}
      </span>
    </span>
  );
}

/**
 * The Project field: tiles when the Projects offered are few, else the quick picks' tiles and
 * "Find a Project". The choice shows once, as its tile, or in the box when it isn't one.
 */
export function ProjectPicker({
  label,
  picks,
  value,
  onChange,
}: {
  readonly label: string;
  readonly picks: ProjectPicks;
  /** The choice; undefined for none yet. */
  readonly value: ProjectChoice | undefined;
  readonly onChange: (choice: ProjectChoice) => void;
}): ReactNode {
  const name = useId();
  const chosenAsTile = value !== undefined && picks.tiles.includes(value);
  return (
    <Field label={label}>
      <div className="project-picker">
        {picks.tiles.length > 0 && (
          <RadioList
            label={label}
            name={name}
            columns
            options={picks.tiles.map((choice) => ({
              value: tileValueOf(choice),
              label: <TileLabel choice={choice} offered={picks.offered} />,
            }))}
            value={chosenAsTile ? tileValueOf(value) : ""}
            onChange={(tile) => onChange(tile === OFFICE_WIDE_TILE ? null : tile)}
          />
        )}
        {picks.searchable && (
          <SearchableSelect
            label="Find a Project"
            labelHidden
            placeholder="Find a Project"
            noMatches={NO_PROJECT_MATCHES}
            selectsOnFocus
            limit={picks.offered.length}
            options={picks.offered.map((project) => ({
              value: project.id,
              label: project.name,
              alsoMatches: [project.mark.label],
              mark: <ProjectMark project={project} />,
            }))}
            value={chosenAsTile || value === undefined || value === null ? "" : value}
            onChange={(projectId) => {
              if (projectId !== "") onChange(projectId);
            }}
          />
        )}
      </div>
    </Field>
  );
}
