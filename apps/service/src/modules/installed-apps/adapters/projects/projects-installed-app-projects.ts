import { Injectable } from "@nestjs/common";
import { ProjectService } from "../../../projects/index.js";
import { InstalledAppProjects } from "../../ports/installed-app-projects.js";

/** The Projects from Projects' `ProjectService`. */
@Injectable()
export class ProjectsInstalledAppProjects extends InstalledAppProjects {
  constructor(private readonly projects: ProjectService) {
    super();
  }

  async nameOf(projectId: string): Promise<string | undefined> {
    return (await this.projects.find(projectId))?.name;
  }

  async maskOf(projectId: string): Promise<(output: string) => string> {
    const mask = await this.projects.outputMaskOf(projectId);
    return (output) => mask.mask(output);
  }

  async maskSoFarOf(projectId: string): Promise<(output: string) => string> {
    const mask = await this.projects.outputMaskOf(projectId);
    return (output) => Buffer.from(mask.chunks().next(Buffer.from(output))).toString();
  }
}
