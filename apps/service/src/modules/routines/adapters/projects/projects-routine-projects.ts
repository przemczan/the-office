import { Injectable } from "@nestjs/common";
import { ProjectService } from "../../../projects/index.js";
import type { RoutineProject } from "../../domain/routine-problems.js";
import type { RoutineTaskKind } from "../../domain/routine.js";
import { RoutineProjects } from "../../ports/routine-projects.js";

@Injectable()
export class ProjectsRoutineProjects extends RoutineProjects {
  constructor(private readonly projects: ProjectService) {
    super();
  }

  async find(projectId: string): Promise<RoutineProject | undefined> {
    const project = await this.projects.find(projectId);
    return (
      project && {
        id: project.id,
        name: project.name,
        commandKeys: project.commands.map(({ key }) => key),
      }
    );
  }

  defaultPipelineFor(projectId: string, kind: RoutineTaskKind): Promise<string | undefined> {
    return this.projects.defaultPipelineFor(projectId, kind);
  }
}
