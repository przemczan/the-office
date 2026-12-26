import {
  NOTHING_PICKED,
  projectsOfAllowed,
  ROWS_WITH_PROJECTS,
  takesOfficeWide,
  type ToolProjects,
} from "../../domain/row-projects.js";
import type { ToolAccess } from "../../domain/tool-access.js";

/**
 * Keeps the column `projects`, the one choice for every row that the release before reads, beside
 * `row_projects`, so an update's rollback leaves a tool reading no more than its users picked. It
 * goes, with the column, once no release that reads it can be rolled back to.
 */

/** The one choice of the release before: these Projects or, with null, every one, Office-wide too. */
export type OneChoice = readonly string[] | null;

/** What `row_projects` holds: each row's choice, and what the save wrote in `projects` beside it. */
export interface StoredRowProjects {
  readonly rows: ToolProjects;
  readonly wroteForPreviousRelease: OneChoice;
}

/** Matches no Project: that release's contract takes no empty list, which would fail its whole shelf. */
const NO_PROJECT = "no-project";

/** The most that every allowed row has: what is picked on some rows alone is left out. */
export function oneChoiceOf(
  rows: ToolProjects,
  access: ToolAccess,
  everyProject: readonly string[],
): OneChoice {
  const allowed = ROWS_WITH_PROJECTS.filter((key) => access[key] !== undefined).map((key) => {
    const { projects, officeWide } = rows[key] ?? NOTHING_PICKED;
    return { projects, isEverything: projects === null && (officeWide || !takesOfficeWide(key)) };
  });
  if (allowed.length > 0 && allowed.every(({ isEverything }) => isEverything)) return null;
  const shared =
    allowed.length === 0
      ? []
      : allowed.reduce<readonly string[]>(
          (left, { projects }) => left.filter((id) => projects === null || projects.includes(id)),
          // Picked ids too, so one that isn't a Project any more is kept as it was.
          [...new Set([...everyProject, ...allowed.flatMap(({ projects }) => projects ?? [])])],
        );
  return shared.length === 0 ? [NO_PROJECT] : shared;
}

/**
 * Each row's choice as stored. A tool this release never saved has the one choice on every row it
 * was allowed, and so has one the release before changed since: what a user took away there stays away.
 */
export function rowProjectsOf(
  stored: StoredRowProjects | null,
  oneChoice: OneChoice,
  access: ToolAccess,
): ToolProjects {
  if (stored && isSame(stored.wroteForPreviousRelease, oneChoice)) {
    return projectsOfAllowed(stored.rows, access);
  }
  const projects = oneChoice && oneChoice.filter((id) => id !== NO_PROJECT);
  return projectsOfAllowed(
    Object.fromEntries(
      ROWS_WITH_PROJECTS.map((key) => [
        key,
        { projects, officeWide: projects === null && takesOfficeWide(key) },
      ]),
    ),
    access,
  );
}

function isSame(one: OneChoice, other: OneChoice): boolean {
  if (one === null || other === null) return one === other;
  return one.length === other.length && one.every((id) => other.includes(id));
}
