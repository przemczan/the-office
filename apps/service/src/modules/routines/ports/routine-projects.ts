import type { RoutineProject } from "../domain/routine-problems.js";
import type { RoutineTaskKind } from "../domain/routine.js";

/** The Projects, as Routines read them. */
export abstract class RoutineProjects {
  abstract find(projectId: string): Promise<RoutineProject | undefined>;
  /** The Pipeline a new Task of the Kind gets there. */
  abstract defaultPipelineFor(
    projectId: string,
    kind: RoutineTaskKind,
  ): Promise<string | undefined>;
  /** The base branch's tip a run's Task started from; undefined while it isn't known. */
  abstract startedFrom(projectId: string, taskId: string): Promise<string | undefined>;
  /** Whether the commit is in the history the Task's branch started from. */
  abstract startedAfter(projectId: string, taskId: string, commit: string): Promise<boolean>;
  /** Each commit's page on the Project's code host, by the commit; one it can't tell is left out. */
  abstract commitUrls(
    projectId: string,
    commits: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
}
