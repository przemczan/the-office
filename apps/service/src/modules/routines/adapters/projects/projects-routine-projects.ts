import { Injectable } from "@nestjs/common";
import { ProjectService, TaskWorktrees } from "../../../projects/index.js";
import type { RoutineProject } from "../../domain/routine-problems.js";
import type { RoutineTaskKind } from "../../domain/routine.js";
import { RoutineProjects } from "../../ports/routine-projects.js";

@Injectable()
export class ProjectsRoutineProjects extends RoutineProjects {
  constructor(
    private readonly projects: ProjectService,
    private readonly worktrees: TaskWorktrees,
  ) {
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

  startedFrom(projectId: string, taskId: string): Promise<string | undefined> {
    return this.worktrees.startedFrom(projectId, taskId);
  }

  startedAfter(projectId: string, taskId: string, commit: string): Promise<boolean> {
    return this.worktrees.startedAfter(projectId, taskId, commit);
  }
}
