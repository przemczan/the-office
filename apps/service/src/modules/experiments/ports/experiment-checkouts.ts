import type { Experiment } from "../domain/experiment.js";
import type { ScoringPlace } from "../domain/scoring.js";

/** What changed between two versions. */
export interface VersionChanges {
  readonly files: readonly {
    readonly path: string;
    readonly previousPath: string | undefined;
    /** Undefined for a binary file. */
    readonly lines: { readonly added: number; readonly removed: number } | undefined;
    readonly deleted: boolean;
  }[];
  readonly diff: string;
  /** Whether `diff` was cut, being longer than the page can show. */
  readonly diffCut: boolean;
}

/** A version, with the one the Experiment started from. */
export interface VersionSinceStart {
  readonly startedFrom: string;
  readonly commit: string;
}

/** How a version stands to the base branch as it is now. */
export interface FitOnBase {
  readonly baseBranch: string;
  /** How many commits the base branch has that the Experiment didn't start from. */
  readonly newCommits: number;
  /** The files a merge of the two would conflict on; none while the change still fits. */
  readonly conflictedFiles: readonly string[];
}

/** Each Experiment's own worktree, with its run environment, and its versions (spec 5.5). */
export abstract class ExperimentCheckouts {
  /** Makes it anew at the freshly fetched base branch; answers the commit. */
  abstract openAtBase(experiment: Experiment): Promise<string>;
  /** Makes it anew at `commit`, such as when a restart finds it gone. */
  abstract openAt(experiment: Experiment, commit: string): Promise<void>;
  abstract isOpen(experiment: Experiment): Promise<boolean>;
  /** Sets it exactly to `commit`; the install no longer stands when a file it made changed since. */
  abstract setTo(
    experiment: Experiment,
    commit: string,
  ): Promise<{ readonly installStands: boolean }>;
  /** Records what changed since `parent` as a version; answers `parent` when nothing did. */
  abstract recordVersion(
    experiment: Experiment,
    version: { readonly name: string; readonly parent: string; readonly message: string },
  ): Promise<string>;
  /** Every path changed between two versions, both of a rename. */
  abstract changedPaths(
    experiment: Experiment,
    from: string,
    to: string,
  ): Promise<readonly string[]>;
  abstract changesBetween(
    experiment: Experiment,
    from: string,
    to: string,
  ): Promise<VersionChanges>;
  abstract fitOnBase(experiment: Experiment, version: VersionSinceStart): Promise<FitOnBase>;
  /** Keeps all it changed since the start for the Task's branch to start with. */
  abstract keepAsStartingChange(
    experiment: Experiment,
    version: VersionSinceStart,
    task: { readonly taskId: string; readonly message: string },
  ): Promise<void>;
  /** Forgets it, as when the Task couldn't be made. */
  abstract dropStartingChange(experiment: Experiment, taskId: string): Promise<void>;
  /** Where its commands run. */
  abstract placeOf(experiment: Experiment): ScoringPlace;
  /** Stops its run environment once no command runs in it, its worktree kept; nothing when none runs. */
  abstract freeRunEnvironment(experiment: Experiment): Promise<void>;
  /** Removes it with its run environment, its versions kept; nothing when there is neither. */
  abstract remove(experiment: Experiment): Promise<void>;
  abstract removeVersions(experiment: Experiment): Promise<void>;
}
