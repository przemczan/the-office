import { Injectable } from "@nestjs/common";

/** A Routine that names a Pipeline, as the refusal to remove the Pipeline words it. */
export interface PipelineRoutine {
  readonly title: string;
  readonly projectName: string;
}

export type PipelineRoutineLister = (pipelineId: string) => Promise<readonly PipelineRoutine[]>;

/**
 * The Routines that name a Pipeline, which the Routines module registers a lister for as it starts,
 * so a removal is refused naming them without Pipelines calling Routines, which imports it. A
 * lister that throws fails the removal: better kept than taken from a Routine.
 */
@Injectable()
export class PipelineRoutines {
  private lister: PipelineRoutineLister | undefined;

  register(lister: PipelineRoutineLister): void {
    this.lister = lister;
  }

  /** Those of every Project, On or Off; none while no lister is registered. */
  async naming(pipelineId: string): Promise<readonly PipelineRoutine[]> {
    return (await this.lister?.(pipelineId)) ?? [];
  }
}
