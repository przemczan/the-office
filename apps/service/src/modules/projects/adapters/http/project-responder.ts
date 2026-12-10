import { Injectable } from "@nestjs/common";
import type { Project as ProjectResponse } from "@the-office/contracts";
import { ProjectIssueHosts } from "../../application/project-issue-hosts.js";
import { ProjectService } from "../../application/project-service.js";
import type { Project } from "../../domain/project.js";
import { ProjectSpaceSource } from "../../ports/project-space-source.js";
import { toProjectResponse } from "./project-responses.js";

/**
 * The Project as the API shows it, read now: its code host from git's config, its Pipeline for
 * publishing a branch resolved and its Project space through Projects' own port.
 */
@Injectable()
export class ProjectResponder {
  constructor(
    private readonly issueHosts: ProjectIssueHosts,
    private readonly projects: ProjectService,
    private readonly projectSpaces: ProjectSpaceSource,
  ) {}

  async respond(project: Project): Promise<ProjectResponse> {
    return toProjectResponse(
      project,
      await this.issueHosts.codeHostNameOf(project),
      await this.projects.publishingPipelineIdOf(project),
      (await this.projectSpaces.of(project.id)) ?? null,
    );
  }

  /** Every Project given, reading the Project spaces once. */
  async respondAll(projects: readonly Project[]): Promise<ProjectResponse[]> {
    const projectSpaces = await this.projectSpaces.all();
    return Promise.all(
      projects.map(async (project) =>
        toProjectResponse(
          project,
          await this.issueHosts.codeHostNameOf(project),
          await this.projects.publishingPipelineIdOf(project),
          projectSpaces.get(project.id) ?? null,
        ),
      ),
    );
  }
}
