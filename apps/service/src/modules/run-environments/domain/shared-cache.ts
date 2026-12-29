import { LABEL, officeLabels, type Labels } from "./run-environment.js";

/** What a Project's Shared cache holds, in volumes of its own (spec §5.5, "The Shared cache"). */
export interface SharedCacheContents {
  readonly filledAt: Date;
  /** The base branch's commit it was filled from. */
  readonly commit: string;
  readonly sizeBytes: number;
  /** Names the volumes of this fill, so the next one's are others. */
  readonly generation: string;
  /** The volumes it holds, by their names in the Project's compose file. */
  readonly volumes: readonly string[];
}

/** Why a fill failed, with the end of its output, masked. */
export interface SharedCacheFailure {
  readonly failedAt: Date;
  readonly because: string;
  readonly output: string;
}

/** A Project's Shared cache as The Office keeps it. */
export interface SharedCache {
  readonly projectId: string;
  /** Undefined while it was never filled, or since it was cleared. */
  readonly contents: SharedCacheContents | undefined;
  /**
   * What the files that start a fill were at the last fill that ended, passed or failed, so the
   * same files don't start another.
   */
  readonly attemptedDigest: string | undefined;
  /** The user asked for a fill that hasn't ended. */
  readonly fillAsked: boolean;
  /** Undefined once a fill passed. */
  readonly lastFailure: SharedCacheFailure | undefined;
}

/**
 * What the name of every volume of this Office's Shared caches starts with, and no other volume's:
 * they are found by it, never by a label, as a Task's own definition can write any label.
 */
export function sharedCacheVolumePrefix(instance: string): string {
  return `office-${instance}-shared-cache-`;
}

/** The volume holding `volume`, a name in the Project's compose file, as the fill left it. */
export function sharedCacheVolumeOf(
  instance: string,
  projectId: string,
  generation: string,
  volume: string,
): string {
  const owner = projectId.replace(/[^A-Za-z0-9_.-]/g, "-");
  return `${sharedCacheVolumePrefix(instance)}${owner}-${generation}-${volume}`;
}

export function sharedCacheLabels(instance: string, projectId: string): Labels {
  return { ...officeLabels(instance), [LABEL.sharedCacheOf]: projectId };
}
