import { giversOfAllowed, giversOfSites } from "../../domain/access-given.js";
import { DECLARATION_DEFAULTS, type Declaration } from "../../domain/declaration.js";
import { installedAppsOfAllowed } from "../../domain/row-installed-apps.js";
import { peopleOfAllowed } from "../../domain/row-people.js";
import type { DoneBy, ShelfTool } from "../../domain/shelf-tool.js";
import { oneChoiceOf, rowProjectsOf } from "./previous-release-projects.js";
import { backgroundOf, storedBackground } from "./previous-release-versions.js";
import type { StoredDeclaration } from "./shelf-tools.schema.js";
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
  {
    switchedOff,
    removed,
    backgroundStopped,
    projects,
    accessGivers,
    siteGivers,
    ...columns
  }: ShelfTool,
  everyProject: readonly string[],
): ToolColumns {
  const oneChoice = oneChoiceOf(projects, columns.access, everyProject);
  return {
    ...columns,
    projects: oneChoice,
    accessGivers: storedGivers(accessGivers),
    siteGivers: storedGivers(giversOfSites(siteGivers, columns.sites)),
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
  siteGivers,
  ...columns
}: ToolRow): ShelfTool {
  return {
    ...columns,
    projects: rowProjectsOf(rowProjects, projects, columns.access),
    // The release before takes an access back without them.
    installedApps: installedAppsOfAllowed(installedApps, columns.access),
    people: peopleOfAllowed(people, columns.access),
    accessGivers: giversOfAllowed(giversOf(accessGivers), columns.access),
    siteGivers: giversOfSites(giversOf(siteGivers), columns.sites),
    switchedOff: doneBy(switchedOffBy, switchedOffAt),
    removed: doneBy(removedBy, removedAt),
    backgroundStopped:
      backgroundStoppedWhy && backgroundStoppedAt
        ? { why: backgroundStoppedWhy, at: backgroundStoppedAt }
        : null,
  };
}

export function declarationOf(stored: StoredDeclaration): Declaration {
  return { ...DECLARATION_DEFAULTS, ...stored, background: backgroundOf(stored.background) };
}

export function storedDeclaration(declaration: Declaration): StoredDeclaration {
  return { ...declaration, background: storedBackground(declaration.background) };
}

/** Who gave what, by its access or its site. */
type Givers = Readonly<Partial<Record<string, DoneBy>>>;
type StoredGivers = Readonly<
  Partial<Record<string, { readonly by: DoneBy["by"]; readonly at: string }>>
>;

function storedGivers(givers: Givers): StoredGivers {
  return Object.fromEntries(
    Object.entries(givers).flatMap(([key, giver]) =>
      giver ? [[key, { by: giver.by, at: giver.at.toISOString() }]] : [],
    ),
  );
}

function giversOf(stored: StoredGivers): Givers {
  return Object.fromEntries(
    Object.entries(stored).flatMap(([key, giver]) =>
      giver ? [[key, { by: giver.by, at: new Date(giver.at) }]] : [],
    ),
  );
}

export function doneBy(by: DoneBy["by"] | null, at: Date | null): DoneBy | null {
  return by === null || at === null ? null : { by, at };
}
