import { Injectable } from "@nestjs/common";
import { ProjectService } from "../../../projects/index.js";
import { KnownProjects } from "../../ports/known-projects.js";

/** The Projects as Projects' own service lists them. */
@Injectable()
export class ProjectsKnownProjects extends KnownProjects {
  constructor(private readonly projects: ProjectService) {
    super();
  }

  async ids(): Promise<readonly string[]> {
    return (await this.projects.list()).map(({ id }) => id);
  }
}
