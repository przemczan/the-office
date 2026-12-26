import {
  shelfToolAccessEntry,
  type ShelfToolAccess,
  type ShelfToolAccessKey,
  type ShelfToolRowProjects,
} from "@the-office/contracts";

/** What a row allowed anew has: it works in no Project until the user picks. */
export const NOTHING_PICKED: ShelfToolRowProjects = { projects: [], officeWide: false };

/** The rows the user picks Projects for in one window: a single one, or all that aren't Off. */
export interface PickTarget {
  readonly rows: readonly ShelfToolAccess[];
  readonly allRows: boolean;
}

export function takesProjects(key: ShelfToolAccessKey): boolean {
  return shelfToolAccessEntry(key).ownChoice !== null;
}

export function takesOfficeWide({ key }: { readonly key: ShelfToolAccessKey }): boolean {
  return shelfToolAccessEntry(key).ownChoice === "projects-and-office-wide";
}

/** The rows Projects can be picked for now: a row that is Off has none. */
export function rowsToPickFor(rows: readonly ShelfToolAccess[]): readonly ShelfToolAccess[] {
  return rows.filter(({ setting, projects }) => setting !== "off" && projects !== null);
}

/** The rows that are allowed but can't work yet, as nothing is picked for them. */
export function rowsWithNothingPicked(
  rows: readonly ShelfToolAccess[],
): readonly ShelfToolAccess[] {
  return rowsToPickFor(rows).filter(({ projects }) => projects !== null && isNothing(projects));
}

function isNothing({ projects, officeWide }: ShelfToolRowProjects): boolean {
  return projects?.length === 0 && !officeWide;
}

/** What a row's own choice says: "In 3 Projects and Office-wide". */
export function pickedWords(picked: ShelfToolRowProjects): string {
  const { projects, officeWide } = picked;
  if (isNothing(picked)) return "In no Project yet";
  if (projects === null) {
    return officeWide
      ? "In every Project, later ones too, and Office-wide"
      : "In every Project, later ones too";
  }
  if (projects.length === 0) return "Office-wide alone";
  const inProjects = projects.length === 1 ? "In 1 Project" : `In ${projects.length} Projects`;
  return officeWide ? `${inProjects} and Office-wide` : inProjects;
}

/** The window's name, after its row: "Where it may read Tasks". */
export function pickingTitle({ rows: [row], allRows }: PickTarget): string {
  if (allRows || row === undefined) return "Projects for all rows";
  const { title } = shelfToolAccessEntry(row.key);
  return `Where it may ${title.charAt(0).toLowerCase()}${title.slice(1)}`;
}

/** What picking starts with: what its rows have already, or nothing where they differ. */
export function pickedNow({ rows }: PickTarget): ShelfToolRowProjects {
  const picks = rows.flatMap(({ projects }) => projects ?? []);
  const [first] = picks;
  if (first === undefined || !picks.every((each) => haveSameProjects(each, first))) {
    return NOTHING_PICKED;
  }
  const withOfficeWide = rows.filter(takesOfficeWide);
  return {
    projects: first.projects,
    officeWide:
      withOfficeWide.length > 0 &&
      withOfficeWide.every(({ projects }) => projects?.officeWide === true),
  };
}

function haveSameProjects(one: ShelfToolRowProjects, other: ShelfToolRowProjects): boolean {
  if (one.projects === null || other.projects === null) return one.projects === other.projects;
  const ids = new Set(one.projects);
  return ids.size === other.projects.length && other.projects.every((id) => ids.has(id));
}
