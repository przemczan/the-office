import { giversOfAllowed, type AccessGivers } from "../../domain/access-given.js";
import { DECLARATION_DEFAULTS, type Declaration } from "../../domain/declaration.js";
import { installedAppsOfAllowed } from "../../domain/row-installed-apps.js";
import { peopleOfAllowed } from "../../domain/row-people.js";
import type { DoneBy, ShelfTool } from "../../domain/shelf-tool.js";
import { oneChoiceOf, rowProjectsOf } from "./previous-release-projects.js";
import type { StoredAccessGivers, StoredDeclaration } from "./shelf-tools.schema.js";
import type { ToolRow } from "./stored-data.js";

/** The columns a change of the tool writes; those of its saved data, its events and its limit change apart. */
type ToolColumns = Omit<
  ToolRow,
  | "dataFormat"
  | "dataRevision"
  | "dataChangedAt"
  | "eventsDropped"
  | "eventsLeftOut"
  | "limitToldOn"
>;

/** `everyProject` holds the ids of the Projects there are now. */
export function rowOf(
  { switchedOff, removed, backgroundStopped, projects, accessGivers, ...columns }: ShelfTool,
  everyProject: readonly string[],
): ToolColumns {
  const oneChoice = oneChoiceOf(projects, columns.access, everyProject);
  return {
    ...columns,
    projects: oneChoice,
    accessGivers: storedGivers(accessGivers),
    rowProjects: { rows: projects, wroteForPreviousRelease: oneChoice },
    switchedOffBy: switchedOff?.by ?? null,
    switchedOffAt: switchedOff?.at ?? null,
    removedBy: removed?.by ?? null,
    removedAt: removed?.at ?? null,
    backgroundStoppedWhy: backgroundStopped?.why ?? null,
    backgroundStoppedAt: backgroundStopped?.at ?? null,
  };
}

export function toolOf({
  switchedOffBy,
  switchedOffAt,
  removedBy,
  removedAt,
  backgroundStoppedWhy,
  backgroundStoppedAt,
  eventsDropped: _eventsDropped,
  eventsLeftOut: _eventsLeftOut,
  limitToldOn: _limitToldOn,
  dataFormat: _dataFormat,
  dataRevision: _dataRevision,
  dataChangedAt: _dataChangedAt,
  projects,
  installedApps,
  people,
  rowProjects,
  accessGivers,
  ...columns
}: ToolRow): ShelfTool {
  return {
    ...columns,
    projects: rowProjectsOf(rowProjects, projects, columns.access),
    // The release before takes an access back without them.
    installedApps: installedAppsOfAllowed(installedApps, columns.access),
    people: peopleOfAllowed(people, columns.access),
    accessGivers: giversOfAllowed(giversOf(accessGivers), columns.access),
    switchedOff: doneBy(switchedOffBy, switchedOffAt),
    removed: doneBy(removedBy, removedAt),
    backgroundStopped:
      backgroundStoppedWhy && backgroundStoppedAt
        ? { why: backgroundStoppedWhy, at: backgroundStoppedAt }
        : null,
  };
}

export function declarationOf(stored: StoredDeclaration): Declaration {
  const { background } = stored;
  return {
    ...DECLARATION_DEFAULTS,
    ...stored,
    background: background ? { ...background, schedule: background.schedule ?? null } : null,
  };
}

function storedGivers(givers: AccessGivers): StoredAccessGivers {
  return Object.fromEntries(
    Object.entries(givers).map(([key, { by, at }]) => [key, { by, at: at.toISOString() }]),
  );
}

function giversOf(stored: StoredAccessGivers): AccessGivers {
  return Object.fromEntries(
    Object.entries(stored).map(([key, { by, at }]) => [key, { by, at: new Date(at) }]),
  );
}

export function doneBy(by: DoneBy["by"] | null, at: Date | null): DoneBy | null {
  return by === null || at === null ? null : { by, at };
}
