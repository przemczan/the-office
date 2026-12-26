import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
} from "@the-office/contracts/shelf-tool-access-list";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import type { AccessKey, ToolAccess } from "./tool-access.js";

/** What a user picked for one access row (spec §2.19, "In which Projects"). */
export interface RowProjects {
  /** Their ids; Every Project, later ones too, with null. */
  readonly projects: readonly string[] | null;
  /** Whether it reaches the records in no Project, and the whole Office's figures. */
  readonly officeWide: boolean;
}

/** Of each row that is allowed and takes Projects; one left out has nothing picked. */
export type ToolProjects = Readonly<Partial<Record<AccessKey, RowProjects>>>;

export const NOTHING_PICKED: RowProjects = { projects: [], officeWide: false };

/** The rows a user picks Projects for. */
export const ROWS_WITH_PROJECTS = SHELF_TOOL_ACCESS_KEYS.filter((key) => {
  const { ownChoice } = shelfToolAccessEntry(key);
  return ownChoice === "projects" || ownChoice === "projects-and-office-wide";
});

export function takesOfficeWide(key: AccessKey): boolean {
  return shelfToolAccessEntry(key).ownChoice === "projects-and-office-wide";
}

export function isNothingPicked({ projects, officeWide }: RowProjects): boolean {
  return projects?.length === 0 && !officeWide;
}

/** Whether a record in these Projects is in the row's: one in none is Office-wide. */
export function isInRow(
  { projects, officeWide }: RowProjects,
  recordProjects: readonly string[],
): boolean {
  if (recordProjects.length === 0) return officeWide;
  return projects === null || recordProjects.some((id) => projects.includes(id));
}

/** Whether every one of these Projects is in the row's, as a private text of them all needs. */
export function areAllInRow(picked: RowProjects, recordProjects: readonly string[]): boolean {
  return (
    isInRow(picked, recordProjects) &&
    recordProjects.every((projectId) => isInRow(picked, [projectId]))
  );
}

/** The Projects with one row's picked; Office-wide counts only on a row that has it. */
export function withRowProjects(
  projects: ToolProjects,
  access: ToolAccess,
  key: AccessKey,
  picked: RowProjects,
): ToolProjects {
  if (!ROWS_WITH_PROJECTS.includes(key)) {
    throw new ShelfToolRefused([`Projects aren't picked for "${key}".`]);
  }
  if (access[key] === undefined) {
    throw new ShelfToolRefused([`"${key}" is Off, so it has no Projects. Allow it first.`]);
  }
  return {
    ...projects,
    [key]: { projects: picked.projects, officeWide: picked.officeWide && takesOfficeWide(key) },
  };
}

/** The Projects of the rows still allowed: a row allowed again later starts with none. */
export function projectsOfAllowed(projects: ToolProjects, access: ToolAccess): ToolProjects {
  return Object.fromEntries(
    ROWS_WITH_PROJECTS.flatMap((key) =>
      projects[key] === undefined || access[key] === undefined ? [] : [[key, projects[key]]],
    ),
  );
}
