import { Injectable } from "@nestjs/common";
import { ProjectService } from "../../../projects/index.js";
import { OfficeProjects, type ProjectRecord } from "../../ports/office-records.js";

@Injectable()
export class ProjectsOfficeProjects extends OfficeProjects {
  constructor(private readonly projects: ProjectService) {
    super();
  }

  async list(): Promise<readonly ProjectRecord[]> {
    return (await this.projects.list()).map(({ id, name, mark, repositoryUrl }) => ({
      id,
      name,
      mark,
      repositoryUrl,
    }));
  }
}
