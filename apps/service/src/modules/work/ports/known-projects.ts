import type { TaskKind } from "../domain/task.js";

/**
 * What Work needs to know of a Project: that it exists, the Pipeline a new Task follows, how many
 * of its Tasks may be started at once, and what a Task's Brief says of it.
 */
export interface KnownProject {
  readonly id: string;
  readonly name: string;
  readonly baseBranch: string;
  readonly defaultPipeline: string;
  /** Its install command line; empty while not set. */
  readonly installCommand: string;
  /** Its other commands, in its order; a command line is empty while not set. */
  readonly commands: readonly KnownProjectCommand[];
  /** Whether sessions on its Tasks also get the repository's own skills. */
  readonly useProjectSkills: boolean;
  /** The keys of the repository's skills and commands the Project turned off, each by itself. */
  readonly projectSkillsOff: readonly string[];
  /** How many of its Tasks may be started at once (In progress, Waiting on you or Paused). */
  readonly projectLimit: number;
  /** How a Task's Publish puts its work into the base branch (spec 2.3). */
  readonly publishingMode: KnownPublishingMode;
  /** Whether a Task's Definition of Done not reported met is asked about (spec 2.3.3). */
  readonly askWhenNotReportedMet: boolean;
  /**
   * The Pipeline Publish a branch runs and the Stages of it left unticked by default (spec 2.1.1);
   * a null Pipeline, or none given, is the built-in Publish a branch Pipeline with every Stage ticked.
   */
  readonly pipelineForPublishingABranch?: {
    readonly pipelineId: string | null;
    readonly untickedStages: readonly string[];
  };
}

/** A Project's publishing mode: Push + PR, or merge. */
export type KnownPublishingMode = "push-and-pull-request" | "merge";

/** One of a Project's commands, as a Brief names it. */
export interface KnownProjectCommand {
  readonly key: string;
  readonly name: string;
  readonly commandLine: string;
}

/** The Projects Ideas and Tasks belong to, which the Projects module keeps; the composition root binds it. */
export abstract class KnownProjects {
  /** Undefined when there is no such Project. */
  abstract find(id: string): Promise<KnownProject | undefined>;

  /**
   * The Pipeline a new Task of `kind` gets in the Project: its Kind's own default, else the
   * Project's default Pipeline. Undefined when there is no such Project.
   */
  abstract defaultPipelineFor(projectId: string, kind: TaskKind): Promise<string | undefined>;
}
