import { EXPERIMENTS } from "./experiment-keys.ts";
import { ROUTINES } from "./routine-keys.ts";

/**
 * The office-wide Pipelines and the Project Pipelines alike: both publish the same events, and a
 * Task's picker reads them together.
 */
export const PIPELINES_KEY: readonly unknown[] = ["pipelines"];

export const PROJECT_PIPELINES_KEY: readonly unknown[] = [...PIPELINES_KEY, "project-pipelines"];

export const STAGE_TEMPLATES_KEY: readonly unknown[] = ["stage-templates"];

/**
 * What changes with who fills a Role or holds a duty: the Stage editor's checks and flags, the
 * Routines and the Experiments, which can't run without them, and each Task's Stages, whose Stages
 * naming a duty say who works them. ["tasks"] covers each Task's Stages and their check, kept under
 * the Task's key.
 */
export function staleStaffing(): readonly (readonly unknown[])[] {
  return [
    [...PIPELINES_KEY, "check"],
    [...PROJECT_PIPELINES_KEY, "check"],
    [...STAGE_TEMPLATES_KEY, "check"],
    ROUTINES,
    EXPERIMENTS,
    ["tasks"],
  ];
}
