import { Injectable, type OnModuleInit } from "@nestjs/common";
import { PipelineRoutines } from "../../../pipelines/index.js";
import { Routines } from "../../application/routines.js";
import { RoutineProjects } from "../../ports/routine-projects.js";

/** Gives Pipelines the Routines that name one, which keep it from being removed, as the module starts. */
@Injectable()
export class PipelineRoutinesRegistration implements OnModuleInit {
  constructor(
    private readonly pipelineRoutines: PipelineRoutines,
    private readonly routines: Routines,
    private readonly projects: RoutineProjects,
  ) {}

  onModuleInit(): void {
    this.pipelineRoutines.register(async (pipelineId) => {
      const naming = await this.routines.namingPipeline(pipelineId);
      return Promise.all(
        naming.map(async ({ title, projectId }) => ({
          title,
          projectName: (await this.projects.find(projectId))?.name ?? projectId,
        })),
      );
    });
  }
}
