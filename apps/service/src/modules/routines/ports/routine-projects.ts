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
}
