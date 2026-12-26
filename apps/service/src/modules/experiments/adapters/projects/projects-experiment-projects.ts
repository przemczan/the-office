import { Injectable } from "@nestjs/common";
import { CommittedFiles, ProjectService } from "../../../projects/index.js";
import type { ExperimentProject } from "../../domain/experiment-problems.js";
import { ExperimentProjects } from "../../ports/experiment-projects.js";

@Injectable()
export class ProjectsExperimentProjects extends ExperimentProjects {
  constructor(
    private readonly projects: ProjectService,
    private readonly committedFiles: CommittedFiles,
  ) {
    super();
  }

  async find(projectId: string): Promise<ExperimentProject | undefined> {
    const project = await this.projects.find(projectId);
    return (
      project && {
        id: project.id,
        name: project.name,
        commands: project.commands,
        installCommand: project.installCommand,
        installInputs: project.installInputs,
      }
    );
  }

  async folders(): Promise<readonly { name: string; folder: string }[]> {
    return (await this.projects.list()).map(({ name, path }) => ({ name, folder: path }));
  }

  async baseBranchFiles(projectId: string): Promise<readonly string[]> {
    const commit = await this.committedFiles.lastFetchedBase(projectId);
    return commit === undefined ? [] : this.committedFiles.filePathsAt(projectId, commit);
  }

  filesAt(projectId: string, commit: string): Promise<readonly string[]> {
    return this.committedFiles.filePathsAt(projectId, commit);
  }
}
