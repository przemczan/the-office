import type { IssueUser } from "./issue-settings.js";

/** A Project's settings for its failed CI runs (spec §2.1.1). */
export interface CiFailureSettings {
  /** Whether a failed CI run opens a Bug Task. */
  readonly createTasks: boolean;
  /** Whether those Tasks have Auto mode on; only while `createTasks` is on. */
  readonly autoMode: boolean;
  /** When `createTasks` was switched on: a run that ended before it never makes a Task. */
  readonly createTasksSince: Date | null;
  /** The user who switched it on, named as the creator of the Tasks. */
  readonly createTasksSetBy: IssueUser | null;
}

/** Until the user changes them: no Tasks from failed CI runs. */
export const DEFAULT_CI_FAILURE_SETTINGS: CiFailureSettings = {
  createTasks: false,
  autoMode: false,
  createTasksSince: null,
  createTasksSetBy: null,
};

/** What the user sets: when and by whom it was switched on is the change's own. */
export type CiFailureSettingsChange = Pick<CiFailureSettings, "createTasks" | "autoMode">;

/**
 * The settings after the change `by` makes at `at`. Switching the Tasks on keeps that moment and
 * who did it, off and on again a new one; off, Auto mode is off with them. Undefined when nothing
 * changed.
 */
export function changedCiFailureSettings(
  before: CiFailureSettings,
  { createTasks, autoMode }: CiFailureSettingsChange,
  by: IssueUser,
  at: Date,
): CiFailureSettings | undefined {
  if (!createTasks) return before.createTasks ? DEFAULT_CI_FAILURE_SETTINGS : undefined;
  if (!before.createTasks) {
    return { createTasks, autoMode, createTasksSince: at, createTasksSetBy: by };
  }
  return before.autoMode === autoMode ? undefined : { ...before, autoMode };
}
